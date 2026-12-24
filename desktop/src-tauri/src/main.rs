// Fenêtre Windows de SAM : démarre le backend s'il ne tourne pas, puis affiche son interface.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::sync::Mutex;
use std::thread::sleep;
use std::time::Duration;
use tauri::{Manager, RunEvent, WebviewUrl, WebviewWindowBuilder};

const ADDRESS: &str = "127.0.0.1:3000";

struct Backend(Mutex<Option<Child>>);

/// None : port libre. Some(true) : SAM répond. Some(false) : un autre programme.
fn probe() -> Option<bool> {
    let address: SocketAddr = ADDRESS.parse().unwrap();
    let mut stream = TcpStream::connect_timeout(&address, Duration::from_millis(500)).ok()?;
    stream.set_read_timeout(Some(Duration::from_secs(5))).ok();
    let request = format!("GET /api/status HTTP/1.1\r\nHost: {ADDRESS}\r\nConnection: close\r\n\r\n");
    let mut reply = String::new();
    if stream.write_all(request.as_bytes()).is_ok() {
        stream.read_to_string(&mut reply).ok();
    }
    Some(reply.starts_with("HTTP/1.1 200") && reply.contains("\"mode\""))
}

fn project_root() -> PathBuf {
    std::env::var_os("SAM_HOME").map(PathBuf::from)
        .unwrap_or_else(|| Path::new(env!("CARGO_MANIFEST_DIR")).join("../.."))
}

fn start_backend() -> Result<Option<Child>, String> {
    match probe() {
        Some(true) => return Ok(None),
        Some(false) => return Err(format!("Le port de {ADDRESS} est utilisé par un autre programme.")),
        None => {}
    }
    let root = project_root();
    if !root.join("frontend/dist/index.html").is_file() {
        return Err("Interface absente : lancez npm --prefix frontend run build.".into());
    }
    let python = root.join(if cfg!(windows) { ".venv/Scripts/python.exe" } else { ".venv/bin/python" });
    let mut command = Command::new(&python);
    command.args(["-m", "uvicorn", "backend.app:app", "--host", "127.0.0.1", "--port", "3000"])
        .current_dir(&root);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000); // sans fenêtre de console
    }
    let mut child = command.spawn()
        .map_err(|error| format!("Impossible de lancer {} : {error}", python.display()))?;
    for _ in 0..60 {
        if probe() == Some(true) {
            return Ok(Some(child));
        }
        if matches!(child.try_wait(), Ok(Some(_))) {
            break;
        }
        sleep(Duration::from_millis(500));
    }
    let _ = child.kill();
    Err("Le serveur SAM n'a pas démarré. Lancez-le à la main pour voir l'erreur.".into())
}

fn main() {
    let app = tauri::Builder::default()
        .setup(|app| {
            app.manage(Backend(Mutex::new(start_backend()?)));
            let url = format!("http://{ADDRESS}").parse()?;
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url))
                .title("SAM")
                .inner_size(1200.0, 800.0)
                .min_inner_size(380.0, 500.0)
                .build()?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("démarrage de SAM impossible");
    app.run(|handle, event| {
        if let RunEvent::Exit = event {
            // On arrête seulement le serveur que cette fenêtre a lancé.
            if let Some(mut child) = handle.state::<Backend>().0.lock().unwrap().take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    });
}
