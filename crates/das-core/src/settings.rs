use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub download_dir: String,
    /// Put each category in its own subfolder (Downloads\Video…).
    pub category_folders: bool,
    pub max_concurrent: usize,
    pub connections: u32,
    /// Bytes per second, 0 = unlimited.
    pub speed_limit: u64,
    pub close_to_tray: bool,
    pub notify_on_complete: bool,
    pub start_with_windows: bool,

    // BitTorrent
    /// Port for incoming peers. Picked at random once, then kept so seeding keeps working.
    pub torrent_port: u16,
    pub torrent_upnp: bool,
    pub torrent_dht: bool,
    /// Use uTP (BitTorrent over UDP) as well as TCP.
    pub torrent_utp: bool,
    /// While anything downloads, hold torrent uploads to 80% of the line's upload speed.
    pub protect_downloads: bool,
    /// Upload limit for torrents, bytes per second, 0 = unlimited.
    pub upload_limit: u64,
    /// Stop seeding once uploaded / size reaches this (0 = no ratio limit).
    pub seed_ratio: f32,
    /// Stop seeding after this many minutes (0 = no time limit).
    pub seed_minutes: u32,
    /// Refresh the public feed whenever a public torrent starts or resumes.
    pub auto_public_trackers: bool,
    /// User-supplied trackers added to every new public torrent, one per line.
    pub default_trackers: String,

    /// The welcome tour has been shown (or skipped). A fresh install starts without it; saved
    /// settings from before the tour existed lack the field and count as welcomed, so people
    /// already using DasIDM never see it.
    #[serde(default = "already_welcomed")]
    pub welcomed: bool,
}

fn already_welcomed() -> bool {
    true
}

impl Settings {
    pub fn default_tracker_list(&self) -> Vec<String> {
        self.default_trackers.lines().map(str::trim).filter(|l| !l.is_empty()).map(str::to_string).collect()
    }
}

impl Default for Settings {
    fn default() -> Self {
        let dir = dirs::download_dir().unwrap_or_else(|| std::env::temp_dir().join("Downloads"));
        Self {
            download_dir: dir.to_string_lossy().into_owned(),
            category_folders: true,
            max_concurrent: 4,
            connections: 16,
            speed_limit: 0,
            close_to_tray: true,
            notify_on_complete: true,
            start_with_windows: false,
            torrent_port: 0,
            torrent_upnp: true,
            torrent_dht: true,
            torrent_utp: true,
            protect_downloads: true,
            upload_limit: 0,
            seed_ratio: 1.0,
            seed_minutes: 0,
            auto_public_trackers: true,
            default_trackers: String::new(),
            welcomed: false,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_fresh_install_gets_the_welcome_tour() {
        // Nothing saved yet: a first start.
        assert!(!Settings::default().welcomed);
        // Settings saved by an older DasIDM (no such field): someone who already uses it.
        let old: Settings = serde_json::from_str(r#"{"downloadDir":"D:\\Downloads","maxConcurrent":3,"torrentPort":40000}"#).unwrap();
        assert!(old.welcomed);
        assert!(old.auto_public_trackers);
        assert_eq!(old.max_concurrent, 3);
        // Once seen, it stays seen; not yet seen survives a restart too.
        for seen in [true, false] {
            let s = Settings { welcomed: seen, ..Settings::default() };
            let back: Settings = serde_json::from_str(&serde_json::to_string(&s).unwrap()).unwrap();
            assert_eq!(back.welcomed, seen);
        }
    }
}
