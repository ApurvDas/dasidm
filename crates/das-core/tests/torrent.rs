//! A torrent through the Manager: preview, add, finish into seeding, stop seeding, remove.
//! The swarm is local (librqbit seeder + a tiny HTTP tracker on 127.0.0.1, DHT off).

use axum::routing::get;
use das_core::model::AddTorrentRequest;
use das_core::{Manager, Settings, Status};
use librqbit::spawn_utils::BlockingSpawner;
use librqbit::{AddTorrent, AddTorrentOptions, CreateTorrentOptions, ListenerOptions, Session, SessionOptions};
use std::net::{Ipv4Addr, SocketAddr, TcpListener};
use std::sync::Arc;
use std::time::{Duration, Instant};

fn free_port() -> u16 {
    TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port()
}

async fn wait_for(what: &str, secs: u64, mut ok: impl FnMut() -> bool) {
    let start = Instant::now();
    while !ok() {
        assert!(start.elapsed() < Duration::from_secs(secs), "timed out waiting for {what}");
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn torrent_item_lifecycle() {
    let tmp = tempfile::tempdir().unwrap();
    let seed = tmp.path().join("seed");
    std::fs::create_dir_all(&seed).unwrap();
    let data: Vec<u8> = (0..(1u32 << 20)).map(|i| (i.wrapping_mul(2654435761) >> 24) as u8).collect();
    std::fs::write(seed.join("song.flac"), &data).unwrap();

    // Tracker that always hands out the seeder.
    let seed_port = free_port();
    let peers: Vec<u8> = [127, 0, 0, 1].into_iter().chain(seed_port.to_be_bytes()).collect();
    let body: Arc<Vec<u8>> = Arc::new(
        [b"d8:completei1e10:incompletei0e8:intervali1e5:peers6:".as_slice(), &peers, b"e"].concat(),
    );
    let app = axum::Router::new().route("/announce", get(move || { let b = body.clone(); async move { b.to_vec() } }));
    let tl = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let tracker = format!("http://{}/announce", tl.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(tl, app).await.unwrap() });

    let made = librqbit::create_torrent(
        &seed.join("song.flac"),
        CreateTorrentOptions { name: None, trackers: vec![tracker], piece_length: Some(32 * 1024) },
        &BlockingSpawner::new(2),
    )
    .await
    .unwrap();
    let torrent_file = tmp.path().join("song.torrent");
    std::fs::write(&torrent_file, made.as_bytes().unwrap()).unwrap();
    let seeder = Session::new_with_opts(
        seed.clone(),
        SessionOptions {
            dht: None,
            disable_trackers: true,
            disable_local_service_discovery: true,
            persistence: None,
            ipv4_only: true,
            listen: Some(ListenerOptions { listen_addr: SocketAddr::from((Ipv4Addr::LOCALHOST, seed_port)), ipv4_only: true, ..Default::default() }),
            ..Default::default()
        },
    )
    .await
    .unwrap();
    seeder
        .add_torrent(
            AddTorrent::from_bytes(made.as_bytes().unwrap()),
            Some(AddTorrentOptions { output_folder: Some(seed.to_string_lossy().into_owned()), overwrite: true, ..Default::default() }),
        )
        .await
        .unwrap();

    // DasIDM.
    // Stop the idle torrent session after 1.5 s instead of a minute.
    unsafe { std::env::set_var("DASIDM_TORRENT_IDLE_MS", "1500") };
    let dl = tmp.path().join("Downloads");
    let m = Manager::open(&tmp.path().join("data"), Arc::new(|_| {})).unwrap();
    let port = m.settings().torrent_port;
    assert!(port >= 20000, "a fixed torrent port is picked on first start");
    m.set_settings(Settings {
        download_dir: dl.to_string_lossy().into_owned(),
        torrent_dht: false,
        torrent_upnp: false,
        seed_ratio: 0.0,
        default_trackers: "udp://tracker.invalid:6969/announce\n\n".into(),
        auto_public_trackers: false, // This test swarm must stay on loopback.
        ..m.settings()
    })
    .unwrap();
    tokio::spawn(m.clone().run());

    let p = m.torrent_preview(None, Some(torrent_file.to_string_lossy().into_owned())).await.unwrap();
    assert_eq!(p.files.len(), 1);
    let item = m
        .add_torrent(AddTorrentRequest { info_hash: p.info_hash.clone(), only_files: None, extra_trackers: vec![], save_dir: None, start: true })
        .await
        .unwrap();
    assert_eq!(item.category, "torrents");
    assert!(m.add_torrent(AddTorrentRequest { info_hash: p.info_hash.clone(), only_files: None, extra_trackers: vec![], save_dir: None, start: true }).await.is_err(), "no duplicates");

    wait_for("torrent done and seeding", 60, || {
        m.get(&item.id).is_some_and(|i| i.status == Status::Done && i.torrent.as_ref().is_some_and(|t| t.seeding))
    })
    .await;
    let done = m.get(&item.id).unwrap();
    let path = done.file_path.clone().unwrap();
    assert!(path.ends_with("Torrents\\song.flac"), "{path}");
    assert!(std::fs::read(&path).unwrap() == data, "bytes differ");
    // The default tracker from Settings was added to the torrent.
    assert!(m.torrent_trackers(&item.id).iter().any(|t| t.url.starts_with("udp://tracker.invalid")));

    // Pausing a seeding torrent stops seeding; it stays Done.
    m.pause(&[item.id.clone()]);
    let after = m.get(&item.id).unwrap();
    assert_eq!(after.status, Status::Done);
    assert!(!after.torrent.unwrap().seeding);
    // Nothing to download or seed: the session stops by itself, and Seed starts it again.
    wait_for("idle session stopped", 15, || !m.torrents_running()).await;
    m.seed(&[item.id.clone()]);
    assert!(m.get(&item.id).unwrap().torrent.unwrap().seeding);
    wait_for("session back for seeding", 15, || m.torrents_running()).await;
    assert!(m.torrent_trackers(&item.id).iter().any(|t| t.url.starts_with("udp://tracker.invalid")), "trackers kept across the stop");

    // Deleting the payload while seeding must wake a full check in the existing torrent.
    std::fs::remove_file(&path).unwrap();
    wait_for("deleted torrent file repaired", 40, || {
        m.get(&item.id).is_some_and(|i| i.status == Status::Done)
            && std::fs::read(&path).is_ok_and(|bytes| bytes == data)
    }).await;
    assert!(m.torrent_trackers(&item.id).iter().any(|t| t.url.starts_with("udp://tracker.invalid")), "repair kept trackers");

    // A same-length change does not trigger the automatic missing-file scan.
    // The manual command must catch it by verifying the piece hashes.
    let mut damaged = data.clone();
    damaged[64 * 1024] ^= 1;
    std::fs::write(&path, damaged).unwrap();
    m.recheck_torrent(&item.id).await.unwrap();
    wait_for("manually rechecked torrent repaired", 30, || {
        m.get(&item.id).is_some_and(|i| i.status == Status::Done)
            && std::fs::read(&path).is_ok_and(|bytes| bytes == data)
    }).await;

    // Removing a finished torrent keeps its file unless asked.
    m.remove(&[item.id.clone()], false);
    assert!(m.get(&item.id).is_none());
    tokio::time::sleep(Duration::from_millis(500)).await;
    assert!(std::path::Path::new(&path).exists());
    m.shutdown().await;
    seeder.stop().await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn startup_repairs_missing_selected_torrent_files_without_rewriting_intact_files() {
    let tmp = tempfile::tempdir().unwrap();
    let seed = tmp.path().join("seed");
    std::fs::create_dir(&seed).unwrap();
    let payload = |salt: u8| (0..1024 * 1024).map(|n| ((n % 251) as u8).wrapping_add(salt)).collect::<Vec<_>>();
    let intact = payload(1);
    let missing = payload(2);
    std::fs::write(seed.join("intact.bin"), &intact).unwrap();
    std::fs::write(seed.join("missing.bin"), &missing).unwrap();
    std::fs::write(seed.join("skipped.bin"), payload(3)).unwrap();

    let seed_port = free_port();
    let peers: Vec<u8> = [127, 0, 0, 1].into_iter().chain(seed_port.to_be_bytes()).collect();
    let body = Arc::new([b"d8:completei1e10:incompletei0e8:intervali1e5:peers6:".as_slice(), &peers, b"e"].concat());
    let app = axum::Router::new().route("/announce", get(move || { let b = body.clone(); async move { b.to_vec() } }));
    let tl = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let tracker = format!("http://{}/announce", tl.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(tl, app).await.unwrap() });
    let made = librqbit::create_torrent(
        &seed,
        CreateTorrentOptions { name: None, trackers: vec![tracker], piece_length: Some(32 * 1024) },
        &BlockingSpawner::new(2),
    ).await.unwrap();
    let torrent_file = tmp.path().join("multi.torrent");
    std::fs::write(&torrent_file, made.as_bytes().unwrap()).unwrap();
    let seeder = Session::new_with_opts(
        seed.clone(),
        SessionOptions {
            dht: None, disable_trackers: true, disable_local_service_discovery: true, ipv4_only: true,
            listen: Some(ListenerOptions { listen_addr: SocketAddr::from((Ipv4Addr::LOCALHOST, seed_port)), ipv4_only: true, ..Default::default() }),
            ..Default::default()
        },
    ).await.unwrap();
    let seed_handle = seeder.add_torrent(
        AddTorrent::from_bytes(made.as_bytes().unwrap()),
        Some(AddTorrentOptions { output_folder: Some(seed.to_string_lossy().into_owned()), overwrite: true, ..Default::default() }),
    ).await.unwrap().into_handle().unwrap();
    seed_handle.wait_until_completed().await.unwrap();

    let data_dir = tmp.path().join("data");
    let m = Manager::open(&data_dir, Arc::new(|_| {})).unwrap();
    m.set_settings(Settings {
        download_dir: tmp.path().join("Downloads").to_string_lossy().into_owned(),
        torrent_dht: false, torrent_upnp: false, auto_public_trackers: false,
        seed_ratio: 0.0,
        ..m.settings()
    }).unwrap();
    let task = tokio::spawn(m.clone().run());
    let preview = m.torrent_preview(None, Some(torrent_file.to_string_lossy().into_owned())).await.unwrap();
    let only: Vec<_> = preview.files.iter().filter(|f| !f.path.ends_with("skipped.bin")).map(|f| f.index).collect();
    assert_eq!(only.len(), 2);
    let item = m.add_torrent(AddTorrentRequest {
        info_hash: preview.info_hash, only_files: Some(only.clone()), extra_trackers: vec![], save_dir: None, start: false,
    }).await.unwrap();
    // Give the one-time initialization a chance to finish, then explicitly
    // check the paused torrent and confirm it starts no network transfer.
    let deadline = Instant::now() + Duration::from_secs(10);
    loop {
        match m.recheck_torrent(&item.id).await {
            Ok(()) => break,
            Err(err) if err.contains("already checking") && Instant::now() < deadline =>
                tokio::time::sleep(Duration::from_millis(50)).await,
            Err(err) => panic!("could not recheck paused torrent: {err}"),
        }
    }
    let paused = m.get(&item.id).unwrap();
    assert_eq!(paused.status, Status::Paused);
    assert_eq!(paused.downloaded, 0);
    m.resume(std::slice::from_ref(&item.id));
    wait_for("selected files downloaded", 45, || m.get(&item.id).unwrap().status == Status::Done).await;
    m.pause(std::slice::from_ref(&item.id));
    m.shutdown().await;
    task.abort();
    let output = std::path::PathBuf::from(m.get(&item.id).unwrap().file_path.unwrap());
    let intact_file = output.join("intact.bin");
    let missing_file = output.join("missing.bin");
    let skipped_file = output.join("skipped.bin");
    assert_eq!(std::fs::read(&intact_file).unwrap(), intact);
    assert_eq!(std::fs::read(&missing_file).unwrap(), missing);
    // Some storage backends leave a zero-byte placeholder for a skipped file.
    if skipped_file.exists() {
        std::fs::remove_file(&skipped_file).unwrap();
    }
    let modified = std::fs::metadata(&intact_file).unwrap().modified().unwrap();
    std::fs::remove_file(&missing_file).unwrap();

    let m = Manager::open(&data_dir, Arc::new(|_| {})).unwrap();
    assert!(!m.get(&item.id).unwrap().torrent.unwrap().seeding);
    let task = tokio::spawn(m.clone().run());
    wait_for("missing file repaired on startup", 45, || {
        m.get(&item.id).unwrap().status == Status::Done
            && std::fs::read(&missing_file).is_ok_and(|bytes| bytes == missing)
    }).await;
    assert_eq!(std::fs::read(&intact_file).unwrap(), intact);
    assert_eq!(std::fs::metadata(&intact_file).unwrap().modified().unwrap(), modified);
    assert!(std::fs::metadata(skipped_file).map(|m| m.len()).unwrap_or(0) == 0);
    assert_eq!(m.torrent_files(&item.id).1.unwrap(), only);
    assert!(!m.get(&item.id).unwrap().torrent.unwrap().seeding, "repair kept the user's seeding choice");

    m.shutdown().await;
    task.abort();
    seeder.stop().await;
}

/// A torrent still downloading when DasIDM quits carries on after the next start, and quitting
/// with a live torrent doesn't hang.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn downloading_torrent_resumes_after_restart() {
    let tmp = tempfile::tempdir().unwrap();
    let seed = tmp.path().join("seed");
    std::fs::create_dir_all(&seed).unwrap();
    let data: Vec<u8> = (0..(1u32 << 20)).map(|i| (i.wrapping_mul(2246822519) >> 23) as u8).collect();
    std::fs::write(seed.join("clip.mkv"), &data).unwrap();

    // The tracker points at a seeder that only comes up after the restart.
    let seed_port = free_port();
    let peers: Vec<u8> = [127, 0, 0, 1].into_iter().chain(seed_port.to_be_bytes()).collect();
    let body: Arc<Vec<u8>> = Arc::new([b"d8:completei1e10:incompletei0e8:intervali1e5:peers6:".as_slice(), &peers, b"e"].concat());
    let app = axum::Router::new().route("/announce", get(move || { let b = body.clone(); async move { b.to_vec() } }));
    let tl = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let tracker = format!("http://{}/announce", tl.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(tl, app).await.unwrap() });
    let made = librqbit::create_torrent(
        &seed.join("clip.mkv"),
        CreateTorrentOptions { name: None, trackers: vec![tracker], piece_length: Some(32 * 1024) },
        &BlockingSpawner::new(2),
    )
    .await
    .unwrap();
    let torrent_file = tmp.path().join("clip.torrent");
    std::fs::write(&torrent_file, made.as_bytes().unwrap()).unwrap();

    let data_dir = tmp.path().join("data");
    let dl = tmp.path().join("Downloads");
    let m = Manager::open(&data_dir, Arc::new(|_| {})).unwrap();
    m.set_settings(Settings { download_dir: dl.to_string_lossy().into_owned(), torrent_dht: false, torrent_upnp: false, auto_public_trackers: false, ..m.settings() }).unwrap();
    tokio::spawn(m.clone().run());
    let p = m.torrent_preview(None, Some(torrent_file.to_string_lossy().into_owned())).await.unwrap();
    let id = m
        .add_torrent(AddTorrentRequest { info_hash: p.info_hash.clone(), only_files: None, extra_trackers: vec![], save_dir: None, start: true })
        .await
        .unwrap()
        .id;
    tokio::time::sleep(Duration::from_secs(2)).await;
    assert_eq!(m.get(&id).unwrap().status, Status::Downloading, "no seeder yet");
    tokio::time::timeout(Duration::from_secs(20), m.shutdown()).await.expect("quitting with a live torrent hung");
    drop(m);

    // The seeder comes up; DasIDM starts again on the same data.
    let seeder = Session::new_with_opts(
        seed.clone(),
        SessionOptions {
            dht: None,
            disable_trackers: true,
            disable_local_service_discovery: true,
            persistence: None,
            ipv4_only: true,
            listen: Some(ListenerOptions { listen_addr: SocketAddr::from((Ipv4Addr::LOCALHOST, seed_port)), ipv4_only: true, ..Default::default() }),
            ..Default::default()
        },
    )
    .await
    .unwrap();
    seeder
        .add_torrent(
            AddTorrent::from_bytes(made.as_bytes().unwrap()),
            Some(AddTorrentOptions { output_folder: Some(seed.to_string_lossy().into_owned()), overwrite: true, ..Default::default() }),
        )
        .await
        .unwrap();
    let m2 = Manager::open(&data_dir, Arc::new(|_| {})).unwrap();
    tokio::spawn(m2.clone().run());
    let after = m2.get(&id).unwrap();
    assert_ne!(after.status, Status::Queued, "a torrent must not wait in the HTTP queue");
    wait_for("the torrent to finish after the restart", 60, || {
        let i = m2.get(&id).unwrap();
        assert_ne!(i.status, Status::Failed, "failed after restart: {:?}", i.error);
        i.status == Status::Done
    })
    .await;
    let path = m2.get(&id).unwrap().file_path.unwrap();
    assert!(std::fs::read(&path).unwrap() == data, "bytes differ");
    let _ = tokio::time::timeout(Duration::from_secs(20), m2.shutdown()).await;
    seeder.stop().await;
}
