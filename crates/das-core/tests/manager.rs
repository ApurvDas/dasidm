use das_core::{AddRequest, CoreEvent, Manager, Settings, Status};
use std::sync::{Arc, Mutex};
use std::time::Duration;

async fn server(size: usize) -> String {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        loop {
            let (mut sock, _) = listener.accept().await.unwrap();
            tokio::spawn(async move {
                let mut buf = vec![0u8; 4096];
                let n = sock.read(&mut buf).await.unwrap_or(0);
                let req = String::from_utf8_lossy(&buf[..n]).to_string();
                let range = req
                    .lines()
                    .find_map(|l| l.to_ascii_lowercase().strip_prefix("range: bytes=").map(str::to_owned));
                let (a, b) = match range {
                    Some(r) => {
                        let (a, b) = r.split_once('-').unwrap();
                        let a: usize = a.parse().unwrap();
                        let b: usize = b.trim().parse().unwrap_or(size - 1);
                        (a, b.min(size - 1))
                    }
                    None => (0, size - 1),
                };
                let body: Vec<u8> = (a..=b).map(|i| (i % 251) as u8).collect();
                let head = format!(
                    "HTTP/1.1 206 Partial Content\r\nContent-Length: {}\r\nContent-Range: bytes {a}-{b}/{size}\r\nConnection: close\r\n\r\n",
                    body.len()
                );
                let _ = sock.write_all(head.as_bytes()).await;
                let _ = sock.write_all(&body).await;
            });
        }
    });
    format!("http://{addr}")
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn idle_manager_wakes_in_tray_and_restores_live_progress() {
    let data = tempfile::tempdir().unwrap();
    let downloads = tempfile::tempdir().unwrap();
    let events = Arc::new(Mutex::new(Vec::new()));
    let ev = events.clone();
    let m = Manager::open(data.path(), Arc::new(move |e| ev.lock().unwrap().push(e))).unwrap();
    m.set_visible(false);
    m.set_settings(Settings {
        download_dir: downloads.path().to_string_lossy().into_owned(),
        speed_limit: 512 * 1024,
        ..Settings::default()
    }).unwrap();
    let task = tokio::spawn(m.clone().run());
    let base = server(4 * 1024 * 1024).await;
    tokio::time::sleep(Duration::from_millis(100)).await;
    assert!(m.speed_history().is_empty());
    let item = m.add(AddRequest {
        url: format!("{base}/tray.zip"),
        file_name: None,
        save_dir: None,
        connections: Some(2),
        headers: vec![],
        start: true,
        allow_page: false,
    }).unwrap();
    // A new job wakes the loop well before its next two-second maintenance pass.
    tokio::time::timeout(Duration::from_millis(1400), async {
        while m.speed_history().is_empty() {
            tokio::time::sleep(Duration::from_millis(25)).await;
        }
    }).await.unwrap();
    // Bytes count only after the engine flushes a buffer. At 512 KiB/s, filling
    // two 512 KiB buffers takes longer than the wake-up assertion above.
    tokio::time::timeout(Duration::from_secs(5), async {
        while !m.speed_history().iter().any(|&n| n > 0) {
            tokio::time::sleep(Duration::from_millis(25)).await;
        }
    }).await.unwrap();
    assert!(m.get(&item.id).unwrap().downloaded > 0);
    assert!(!events.lock().unwrap().iter().any(|e| matches!(e, CoreEvent::Progress { .. })));
    m.set_visible(true);
    tokio::time::timeout(Duration::from_secs(3), async {
        while !events.lock().unwrap().iter().any(|e| {
            matches!(e, CoreEvent::Progress { items, .. } if items.iter().any(|i| i.id == item.id && !i.parts.is_empty()))
        }) {
            tokio::time::sleep(Duration::from_millis(25)).await;
        }
    }).await.unwrap();
    let mut settings = m.settings();
    settings.speed_limit = 0;
    m.set_settings(settings).unwrap();
    tokio::time::timeout(Duration::from_secs(12), async {
        while m.get(&item.id).unwrap().status != Status::Done || m.speed_history().last() != Some(&0) {
            tokio::time::sleep(Duration::from_millis(25)).await;
        }
    }).await.unwrap();
    let bytes = std::fs::read(m.get(&item.id).unwrap().file_path.unwrap()).unwrap();
    assert_eq!(bytes.len(), 4 * 1024 * 1024);
    assert!(bytes.iter().enumerate().all(|(i, b)| *b == (i % 251) as u8));
    task.abort();
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn force_start_runs_one_transfer_without_waiting_for_a_slot() {
    let data = tempfile::tempdir().unwrap();
    let downloads = tempfile::tempdir().unwrap();
    let m = Manager::open(data.path(), Arc::new(|_| {})).unwrap();
    m.set_settings(Settings {
        download_dir: downloads.path().to_string_lossy().into_owned(),
        max_concurrent: 1,
        speed_limit: 1024 * 1024,
        ..Settings::default()
    }).unwrap();
    let task = tokio::spawn(m.clone().run());
    let length = 12 * 1024 * 1024;
    let base = server(length).await;
    let add = |name| m.add(AddRequest {
        url: format!("{base}/{name}"),
        file_name: None,
        save_dir: None,
        connections: Some(1),
        headers: vec![],
        start: true,
        allow_page: false,
    }).unwrap().id;
    let running = add("running.bin");
    let waiting = add("waiting.bin");
    let forced = add("force.bin");

    assert_eq!(m.get(&forced).unwrap().status, Status::Queued);
    m.force_start(&forced).unwrap();
    m.force_start(&forced).unwrap(); // Repeated click cannot start a second job.
    assert_eq!(m.get(&running).unwrap().status, Status::Downloading);
    assert_eq!(m.get(&forced).unwrap().status, Status::Downloading);
    assert_eq!(m.get(&waiting).unwrap().status, Status::Queued);
    assert_eq!(m.settings().max_concurrent, 1);
    assert_eq!(m.settings().speed_limit, 1024 * 1024);

    tokio::time::timeout(Duration::from_secs(8), async {
        while m.get(&forced).unwrap().downloaded == 0 {
            tokio::time::sleep(Duration::from_millis(25)).await;
        }
    }).await.unwrap();
    m.pause(std::slice::from_ref(&forced));
    tokio::time::timeout(Duration::from_secs(8), async {
        while m.get(&forced).unwrap().status != Status::Paused {
            tokio::time::sleep(Duration::from_millis(25)).await;
        }
    }).await.unwrap();
    let partial = m.get(&forced).unwrap().downloaded;
    assert!(partial > 0 && partial < length as u64);
    m.resume(std::slice::from_ref(&forced));
    assert_eq!(m.get(&forced).unwrap().status, Status::Queued);
    m.force_start(&forced).unwrap();
    assert_eq!(m.get(&forced).unwrap().status, Status::Downloading);
    assert!(m.get(&forced).unwrap().downloaded >= partial);

    m.set_settings(Settings { speed_limit: 0, ..m.settings() }).unwrap();
    tokio::time::timeout(Duration::from_secs(12), async {
        while [&running, &waiting, &forced].iter().any(|id| m.get(id).unwrap().status != Status::Done) {
            tokio::time::sleep(Duration::from_millis(25)).await;
        }
    }).await.unwrap();
    let done = m.get(&forced).unwrap();
    m.force_start(&forced).unwrap();
    assert_eq!(m.get(&forced).unwrap().status, Status::Done);
    let bytes = std::fs::read(done.file_path.unwrap()).unwrap();
    assert_eq!(bytes.len(), length);
    assert!(bytes.iter().enumerate().all(|(i, b)| *b == (i % 251) as u8));
    task.abort();
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn add_download_complete_and_persist() {
    let data = tempfile::tempdir().unwrap();
    let downloads = tempfile::tempdir().unwrap();
    let events: Arc<Mutex<Vec<CoreEvent>>> = Arc::default();
    let ev = events.clone();
    let m = Manager::open(data.path(), Arc::new(move |e| ev.lock().unwrap().push(e))).unwrap();
    m.set_settings(Settings {
        download_dir: downloads.path().to_string_lossy().into_owned(),
        category_folders: true,
        ..Settings::default()
    })
    .unwrap();
    tokio::spawn(m.clone().run());

    let base = server(3 * 1024 * 1024).await;
    let item = m
        .add(AddRequest {
            url: format!("{base}/music/track.flac"),
            file_name: None,
            save_dir: None,
            connections: Some(4),
            headers: vec![],
            start: true,
            allow_page: false,
        })
        .unwrap();
    assert_eq!(item.category, "music");

    for _ in 0..200 {
        if m.get(&item.id).unwrap().status == Status::Done {
            break;
        }
        tokio::time::sleep(Duration::from_millis(25)).await;
    }
    let done = m.get(&item.id).unwrap();
    assert_eq!(done.status, Status::Done, "error: {:?}", done.error);
    let path = done.file_path.unwrap();
    assert!(path.contains("Music"));
    let bytes = std::fs::read(&path).unwrap();
    assert_eq!(bytes.len(), 3 * 1024 * 1024);
    assert!(bytes.iter().enumerate().all(|(i, b)| *b == (i % 251) as u8));
    assert!(events.lock().unwrap().iter().any(|e| matches!(e, CoreEvent::Completed { .. })));
    drop(m);

    // Reopen: the finished item is still there.
    let m2 = Manager::open(data.path(), Arc::new(|_| {})).unwrap();
    assert_eq!(m2.list().len(), 1);
    assert_eq!(m2.list()[0].status, Status::Done);
}
