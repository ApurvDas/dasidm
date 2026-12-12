//! The public tracker feed is shared across torrents. Only the fixed list URL is
//! requested from GitHub. Torrent names, info hashes and user trackers stay out of it.

use super::*;
use std::collections::HashSet;
use std::net::IpAddr;

const SOURCE: &str = "https://raw.githubusercontent.com/ngosang/trackerslist/master/trackers_all.txt";
const MAX_BYTES: usize = 256 * 1024;
const MAX_TRACKERS: usize = 1024;

type List = Result<Vec<String>, String>;

pub(super) struct Feed {
    source: String,
    cache: PathBuf,
    // A start waits only for a request already in progress. A subsequent start
    // always checks the upstream list again, even a few seconds later.
    last: tokio::sync::Mutex<Option<(Instant, List)>>,
}

impl Feed {
    pub(super) fn new(data_dir: &Path) -> Self {
        Self {
            source: SOURCE.into(),
            cache: data_dir.join("public-trackers.txt"),
            last: Default::default(),
        }
    }

    async fn fetch(&self, engine: &Engine) -> List {
        let requested = Instant::now();
        let mut last = self.last.lock().await;
        if let Some((completed, result)) = last.as_ref() {
            if *completed >= requested {
                return result.clone();
            }
        }
        let result = self.download(engine).await;
        if let Ok(list) = &result {
            let tmp = self.cache.with_extension("tmp");
            if tokio::fs::write(&tmp, list.join("\n")).await.is_ok() {
                let _ = tokio::fs::rename(tmp, &self.cache).await;
            }
        }
        *last = Some((Instant::now(), result.clone()));
        result
    }

    async fn download(&self, engine: &Engine) -> List {
        let (bytes, _) = tokio::time::timeout(Duration::from_secs(8), engine.fetch_small(&self.source, MAX_BYTES))
            .await
            .map_err(|_| "Public tracker request timed out".to_string())?
            .map_err(|e| format!("Could not fetch the public tracker list: {e}"))?;
        parse_list(&bytes)
    }

    async fn automatic(&self, engine: &Engine) -> List {
        match self.fetch(engine).await {
            Ok(list) => Ok(list),
            Err(error) => {
                tracing::warn!("{error}. Checking the last saved public tracker list.");
                let cached = tokio::fs::read(&self.cache).await.map_err(|_| error)?;
                parse_list(&cached)
            }
        }
    }
}

fn public_tracker(line: &str) -> Option<url::Url> {
    if line.is_empty() || line.starts_with('#') || line.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return None;
    }
    let url = das_torrent::parse_tracker(line)?;
    if !url.username().is_empty() || url.password().is_some() || url.fragment().is_some()
        || url.port() == Some(0) || (url.scheme() == "udp" && url.port().is_none())
    {
        return None;
    }
    // The list is remote input. Ignore loopback and local network literals.
    let host = url.host_str()?.trim_matches(['[', ']']).trim_end_matches('.').to_ascii_lowercase();
    if host.is_empty() || host == "localhost" || host.ends_with(".localhost") || host.ends_with(".local") {
        return None;
    }
    if let Ok(ip) = host.parse::<IpAddr>() {
        let local = match ip.to_canonical() {
            IpAddr::V4(v) => v.is_loopback() || v.is_private() || v.is_link_local() || v.is_unspecified() || v.is_broadcast() || v.is_multicast(),
            IpAddr::V6(v) => v.is_loopback() || v.is_unique_local() || v.is_unicast_link_local() || v.is_unspecified() || v.is_multicast(),
        };
        if local {
            return None;
        }
    }
    Some(url)
}

fn parse_list(bytes: &[u8]) -> List {
    let text = std::str::from_utf8(bytes).map_err(|_| "Invalid public tracker list".to_string())?;
    let mut seen = HashSet::new();
    let mut list = Vec::new();
    for url in text.trim_start_matches('\u{feff}').lines().map(str::trim).filter_map(public_tracker) {
        if seen.insert(url.clone()) {
            list.push(url.to_string());
        }
        // Every URL runs its own announce loop. Reject a broken feed as a unit.
        if list.len() > MAX_TRACKERS {
            return Err("The public tracker list is too large".into());
        }
    }
    if list.is_empty() {
        return Err("No valid public trackers were found".into());
    }
    Ok(list)
}

impl Manager {
    pub async fn public_trackers(&self) -> List {
        self.inner.feed.fetch(&self.inner.engine).await
    }
}

impl Inner {
    pub(super) fn refresh_trackers(self: &Arc<Self>, id: &str) {
        let Some(hash) = active_public_hash(&self.state.lock(), id).map(str::to_owned) else { return };
        if self.quitting.load(Ordering::SeqCst) || !self.settings.read().auto_public_trackers {
            return;
        }
        let id = id.to_owned();
        let feed = self.feed.clone();
        let engine = self.engine.clone();
        let owner = Arc::downgrade(self);
        tokio::spawn(async move {
            let Ok(list) = feed.automatic(&engine).await else { return };
            // The download may have been removed, paused or completed during the fetch.
            let Some(me) = owner.upgrade() else { return };
            let state = me.state.lock();
            let settings = me.settings.read();
            if me.quitting.load(Ordering::SeqCst) || !settings.auto_public_trackers || active_public_hash(&state, &id) != Some(&hash) {
                return;
            }
            if let Err(e) = me.torrents.sync_public_trackers(&hash, &list) {
                tracing::warn!("Could not update public trackers: {e}");
            }
        });
    }
}

fn active_public_hash<'a>(state: &'a State, id: &str) -> Option<&'a str> {
    let item = state.items.get(id)?;
    let torrent = item.torrent.as_ref()?;
    (item.status == Status::Downloading && !torrent.private).then_some(torrent.info_hash.as_str())
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::routing::get;
    use std::sync::atomic::AtomicUsize;

    #[test]
    fn parses_the_full_feed_without_duplicates_or_local_addresses() {
        let mut text = String::from("\u{feff}# track list\r\n\r\nhttps://T.example:443/announce\nhttps://t.example/announce\n");
        text.push_str("udp://missing-port.example/announce\nhttps://127.0.0.1/announce\nhttps://[::1]/announce\nhttps://a.local/announce\nftp://a.example/x\n");
        for port in 1..=150 {
            text.push_str(&format!("udp://tracker.example:{port}/announce\n"));
        }
        let list = parse_list(text.as_bytes()).unwrap();
        assert_eq!(list.len(), 151);
        assert_eq!(list[0], "https://t.example/announce");
        assert_eq!(list[150], "udp://tracker.example:150/announce");
        assert!(parse_list(b"<html>unavailable</html>").is_err());
    }

    #[tokio::test]
    async fn refreshes_at_each_start_and_reuses_the_last_good_list_after_restart() {
        let dir = tempfile::tempdir().unwrap();
        let count = Arc::new(AtomicUsize::new(0));
        let app = axum::Router::new().route("/list", get({
            let count = count.clone();
            move || async move {
                match count.fetch_add(1, Ordering::SeqCst) {
                    0 => "udp://first.example:80/announce",
                    1 => "udp://second.example:80/announce",
                    _ => "<html>not a list</html>",
                }
            }
        }));
        let server = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let source = format!("http://{}/list", server.local_addr().unwrap());
        let task = tokio::spawn(async move { axum::serve(server, app).await.unwrap(); });
        let engine = Engine::new(EngineConfig::default());
        let feed = Feed { source: source.clone(), ..Feed::new(dir.path()) };
        assert_eq!(feed.automatic(&engine).await.unwrap(), ["udp://first.example:80/announce"]);
        assert_eq!(feed.automatic(&engine).await.unwrap(), ["udp://second.example:80/announce"]);
        let reopened = Feed { source, ..Feed::new(dir.path()) };
        assert_eq!(reopened.automatic(&engine).await.unwrap(), ["udp://second.example:80/announce"]);
        assert_eq!(count.load(Ordering::SeqCst), 3);
        task.abort();
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn torrent_start_and_resume_update_the_live_list_without_touching_private_torrents() {
        let dir = tempfile::tempdir().unwrap();
        let server = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = server.local_addr().unwrap();
        let original = format!("http://{addr}/announce");
        let count = Arc::new(AtomicUsize::new(0));
        let app = axum::Router::new()
            .route("/announce", get(|| async { "d8:intervali120e5:peers0:e" }))
            .route("/list", get({
                let count = count.clone();
                move || async move {
                    let revision = count.fetch_add(1, Ordering::SeqCst);
                    format!("udp://feed-{revision}.invalid:80/announce")
                }
            }));
        let task = tokio::spawn(async move { axum::serve(server, app).await.unwrap(); });
        let mut manager = Manager::open(&dir.path().join("data"), Arc::new(|_| {})).unwrap();
        Arc::get_mut(&mut manager.inner).unwrap().feed = Arc::new(Feed { source: format!("http://{addr}/list"), ..Feed::new(&manager.inner.data_dir) });
        let custom = "udp://custom.invalid:80/announce";
        manager.set_settings(Settings {
            download_dir: dir.path().join("downloads").to_string_lossy().into_owned(),
            torrent_dht: false,
            torrent_upnp: false,
            default_trackers: custom.into(),
            ..manager.settings()
        }).unwrap();

        let add = |name: &'static str, private| {
            let manager = manager.clone();
            let path = dir.path().join(format!("{name}.torrent"));
            let private_flag = if private { "7:privatei1e" } else { "" };
            std::fs::write(&path, format!(
                "d8:announce{}:{original}4:infod6:lengthi4e4:name{}:{name}12:piece lengthi32768e6:pieces20:abcdefghijklmnopqrst{private_flag}ee",
                original.len(), name.len()
            )).unwrap();
            async move {
                let preview = manager.torrent_preview(None, Some(path.to_string_lossy().into_owned())).await.unwrap();
                assert_eq!(preview.private, private);
                manager.add_torrent(AddTorrentRequest {
                    info_hash: preview.info_hash, only_files: None, extra_trackers: vec![], save_dir: None, start: true,
                }).await.unwrap()
            }
        };
        let public = add("public.bin", false).await;
        let trackers = |id: &str| manager.torrent_trackers(id).into_iter().map(|t| t.url).collect::<Vec<_>>();
        async fn until(mut ready: impl FnMut() -> bool) {
            tokio::time::timeout(Duration::from_secs(10), async {
                while !ready() {
                    tokio::time::sleep(Duration::from_millis(30)).await;
                }
            }).await.expect("torrent did not reach the expected state");
        }
        until(|| trackers(&public.id).iter().any(|u| u.contains("feed-0.invalid"))).await;
        manager.pause(std::slice::from_ref(&public.id));
        let hash = &public.torrent.as_ref().unwrap().info_hash;
        until(|| manager.inner.torrents.stats(hash).is_some_and(|s| s.state == das_torrent::State::Paused)).await;
        manager.resume(std::slice::from_ref(&public.id));
        until(|| trackers(&public.id).iter().any(|u| u.contains("feed-1.invalid"))).await;
        let updated = trackers(&public.id);
        assert!(updated.contains(&original));
        assert!(updated.iter().any(|url| url == custom));
        assert!(!updated.iter().any(|url| url.contains("feed-0.invalid")));

        let private = add("private.bin", true).await;
        assert!(manager.find_more_peers(&private.id).await.is_err());
        assert_eq!(trackers(&private.id), [original]);
        assert_eq!(count.load(Ordering::SeqCst), 2);
        manager.shutdown().await;
        task.abort();
    }
}
