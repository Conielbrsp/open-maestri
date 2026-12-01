use std::io::{self, Read, Write};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use crate::rpc::TransportKind;

pub fn transport_kind() -> TransportKind {
    #[cfg(windows)]
    {
        TransportKind::NamedPipe
    }
    #[cfg(not(windows))]
    {
        TransportKind::UnixSocket
    }
}

pub fn default_endpoint() -> String {
    let pid = std::process::id();
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.subsec_nanos())
        .unwrap_or(0);
    #[cfg(windows)]
    {
        format!(r"\\.\pipe\open-maestri-{pid}-{nanos:08x}")
    }
    #[cfg(not(windows))]
    {
        let dir = std::env::temp_dir();
        dir.join(format!("open-maestri-{pid}-{nanos:08x}.sock"))
            .to_string_lossy()
            .into_owned()
    }
}

#[cfg(windows)]
mod platform {
    use super::*;
    use core::ffi::c_void;
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::ptr::{null, null_mut};

    type HANDLE = *mut c_void;
    type BOOL = i32;

    const INVALID_HANDLE_VALUE: HANDLE = -1isize as HANDLE;
    const ERROR_BROKEN_PIPE: u32 = 109;
    const ERROR_PIPE_BUSY: u32 = 231;
    const ERROR_NO_DATA: u32 = 232;
    const ERROR_PIPE_CONNECTED: u32 = 535;

    const GENERIC_READ: u32 = 0x8000_0000;
    const GENERIC_WRITE: u32 = 0x4000_0000;
    const OPEN_EXISTING: u32 = 3;

    const PIPE_ACCESS_DUPLEX: u32 = 0x0000_0003;
    const PIPE_TYPE_BYTE: u32 = 0x0000_0000;
    const PIPE_READMODE_BYTE: u32 = 0x0000_0000;
    const PIPE_WAIT: u32 = 0x0000_0000;
    const PIPE_REJECT_REMOTE_CLIENTS: u32 = 0x0000_0008;
    const PIPE_UNLIMITED_INSTANCES: u32 = 255;

    const PIPE_BUF_SIZE: u32 = 64 * 1024;

    #[link(name = "kernel32")]
    extern "system" {
        fn CreateNamedPipeW(
            lp_name: *const u16,
            dw_open_mode: u32,
            dw_pipe_mode: u32,
            n_max_instances: u32,
            n_out_buffer_size: u32,
            n_in_buffer_size: u32,
            n_default_timeout: u32,
            lp_security_attributes: *const c_void,
        ) -> HANDLE;
        fn ConnectNamedPipe(h_named_pipe: HANDLE, lp_overlapped: *mut c_void) -> BOOL;
        fn DisconnectNamedPipe(h_named_pipe: HANDLE) -> BOOL;
        fn WaitNamedPipeW(lp_named_pipe_name: *const u16, n_timeout: u32) -> BOOL;
        fn CreateFileW(
            lp_file_name: *const u16,
            dw_desired_access: u32,
            dw_share_mode: u32,
            lp_security_attributes: *const c_void,
            dw_creation_disposition: u32,
            dw_flags_and_attributes: u32,
            h_template_file: HANDLE,
        ) -> HANDLE;
        fn ReadFile(
            h_file: HANDLE,
            lp_buffer: *mut u8,
            n_number_of_bytes_to_read: u32,
            lp_number_of_bytes_read: *mut u32,
            lp_overlapped: *mut c_void,
        ) -> BOOL;
        fn WriteFile(
            h_file: HANDLE,
            lp_buffer: *const u8,
            n_number_of_bytes_to_write: u32,
            lp_number_of_bytes_written: *mut u32,
            lp_overlapped: *mut c_void,
        ) -> BOOL;
        fn FlushFileBuffers(h_file: HANDLE) -> BOOL;
        fn CloseHandle(h_object: HANDLE) -> BOOL;
        fn GetLastError() -> u32;
    }

    fn to_wide(s: &str) -> Vec<u16> {
        OsStr::new(s).encode_wide().chain(Some(0)).collect()
    }

    pub struct IpcStream {
        handle: HANDLE,
        is_server: bool,
    }

    // Win32 pipe HANDLE ownership can safely move across threads.
    unsafe impl Send for IpcStream {}

    impl Drop for IpcStream {
        fn drop(&mut self) {
            if self.handle != INVALID_HANDLE_VALUE && !self.handle.is_null() {
                unsafe {
                    let _ = FlushFileBuffers(self.handle);
                    if self.is_server {
                        let _ = DisconnectNamedPipe(self.handle);
                    }
                    let _ = CloseHandle(self.handle);
                }
                self.handle = INVALID_HANDLE_VALUE;
            }
        }
    }

    impl Read for IpcStream {
        fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
            if buf.is_empty() {
                return Ok(0);
            }
            let mut read_bytes: u32 = 0;
            let to_read = buf.len().min(u32::MAX as usize) as u32;
            let ok = unsafe {
                ReadFile(
                    self.handle,
                    buf.as_mut_ptr(),
                    to_read,
                    &mut read_bytes,
                    null_mut(),
                )
            };
            if ok != 0 {
                return Ok(read_bytes as usize);
            }
            let err = unsafe { GetLastError() };
            if err == ERROR_BROKEN_PIPE || err == ERROR_NO_DATA {
                return Ok(0);
            }
            Err(io::Error::from_raw_os_error(err as i32))
        }
    }

    impl Write for IpcStream {
        fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
            if buf.is_empty() {
                return Ok(0);
            }
            let mut written: u32 = 0;
            let to_write = buf.len().min(u32::MAX as usize) as u32;
            let ok = unsafe {
                WriteFile(
                    self.handle,
                    buf.as_ptr(),
                    to_write,
                    &mut written,
                    null_mut(),
                )
            };
            if ok != 0 {
                return Ok(written as usize);
            }
            Err(io::Error::last_os_error())
        }

        fn flush(&mut self) -> io::Result<()> {
            let ok = unsafe { FlushFileBuffers(self.handle) };
            if ok != 0 {
                Ok(())
            } else {
                Err(io::Error::last_os_error())
            }
        }
    }

    fn create_pipe_instance(wide_name: &[u16]) -> io::Result<HANDLE> {
        let handle = unsafe {
            CreateNamedPipeW(
                wide_name.as_ptr(),
                PIPE_ACCESS_DUPLEX,
                PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS,
                PIPE_UNLIMITED_INSTANCES,
                PIPE_BUF_SIZE,
                PIPE_BUF_SIZE,
                0,
                null(),
            )
        };
        if handle == INVALID_HANDLE_VALUE {
            Err(io::Error::last_os_error())
        } else {
            Ok(handle)
        }
    }

    pub struct IpcListener {
        endpoint: String,
        wide_name: Vec<u16>,
        first_handle: Option<HANDLE>,
        shutdown: Arc<AtomicBool>,
    }

    unsafe impl Send for IpcListener {}

    impl IpcListener {
        pub fn bind(endpoint: impl Into<String>) -> io::Result<Self> {
            let endpoint = endpoint.into();
            let wide_name = to_wide(&endpoint);
            // Create the initial pipe instance synchronously during bind() so clients
            // can connect immediately after `ready` is emitted.
            let first = create_pipe_instance(&wide_name)?;
            Ok(Self {
                endpoint,
                wide_name,
                first_handle: Some(first),
                shutdown: Arc::new(AtomicBool::new(false)),
            })
        }

        pub fn endpoint(&self) -> &str {
            &self.endpoint
        }

        pub fn shutdown_handle(&self) -> IpcShutdownHandle {
            IpcShutdownHandle {
                endpoint: self.endpoint.clone(),
                shutdown: Arc::clone(&self.shutdown),
            }
        }

        pub fn accept(&mut self) -> io::Result<Option<IpcStream>> {
            if self.shutdown.load(Ordering::SeqCst) {
                return Ok(None);
            }
            let handle = match self.first_handle.take() {
                Some(h) => h,
                None => create_pipe_instance(&self.wide_name)?,
            };
            let connected = unsafe { ConnectNamedPipe(handle, null_mut()) };
            if connected == 0 {
                let err = unsafe { GetLastError() };
                if err != ERROR_PIPE_CONNECTED {
                    unsafe {
                        let _ = CloseHandle(handle);
                    }
                    return Err(io::Error::from_raw_os_error(err as i32));
                }
            }
            if self.shutdown.load(Ordering::SeqCst) {
                unsafe {
                    let _ = DisconnectNamedPipe(handle);
                    let _ = CloseHandle(handle);
                }
                return Ok(None);
            }
            // Pre-create the next pipe instance immediately so rapid sequential
            // clients never hit a zero-instance gap.
            self.first_handle = Some(create_pipe_instance(&self.wide_name)?);
            Ok(Some(IpcStream {
                handle,
                is_server: true,
            }))
        }
    }

    impl Drop for IpcListener {
        fn drop(&mut self) {
            if let Some(h) = self.first_handle.take() {
                unsafe {
                    let _ = CloseHandle(h);
                }
            }
        }
    }

    #[derive(Clone)]
    pub struct IpcShutdownHandle {
        endpoint: String,
        shutdown: Arc<AtomicBool>,
    }

    impl IpcShutdownHandle {
        pub fn shutdown(&self) {
            self.shutdown.store(true, Ordering::SeqCst);
            // Wake any blocking ConnectNamedPipe with a short-lived local dial.
            let _ = connect_endpoint(&self.endpoint, Duration::from_millis(250));
        }
    }

    pub fn connect_endpoint(endpoint: &str, timeout: Duration) -> io::Result<IpcStream> {
        let wide = to_wide(endpoint);
        let deadline = std::time::Instant::now() + timeout;

        loop {
            let handle = unsafe {
                CreateFileW(
                    wide.as_ptr(),
                    GENERIC_READ | GENERIC_WRITE,
                    0,
                    null(),
                    OPEN_EXISTING,
                    0,
                    null_mut(),
                )
            };
            if handle != INVALID_HANDLE_VALUE {
                return Ok(IpcStream {
                    handle,
                    is_server: false,
                });
            }
            let err = unsafe { GetLastError() };
            if err == ERROR_PIPE_BUSY {
                let remaining = deadline
                    .saturating_duration_since(std::time::Instant::now())
                    .as_millis()
                    .min(u32::MAX as u128) as u32;
                if remaining == 0 {
                    return Err(io::Error::new(
                        io::ErrorKind::TimedOut,
                        format!("Timed out waiting for busy named pipe '{endpoint}'"),
                    ));
                }
                let _ = unsafe { WaitNamedPipeW(wide.as_ptr(), remaining) };
                continue;
            }
            return Err(io::Error::from_raw_os_error(err as i32));
        }
    }
}

#[cfg(unix)]
mod platform {
    use super::*;
    use std::fs;
    use std::os::unix::fs::PermissionsExt;
    use std::os::unix::net::{UnixListener, UnixStream};
    use std::path::Path;

    pub struct IpcStream(UnixStream);

    impl Read for IpcStream {
        fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
            self.0.read(buf)
        }
    }

    impl Write for IpcStream {
        fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
            self.0.write(buf)
        }

        fn flush(&mut self) -> io::Result<()> {
            self.0.flush()
        }
    }

    pub struct IpcListener {
        endpoint: String,
        listener: UnixListener,
        shutdown: Arc<AtomicBool>,
    }

    impl IpcListener {
        pub fn bind(endpoint: impl Into<String>) -> io::Result<Self> {
            let endpoint = endpoint.into();
            if Path::new(&endpoint).exists() {
                let _ = fs::remove_file(&endpoint);
            }
            let listener = UnixListener::bind(&endpoint)?;
            let _ = fs::set_permissions(&endpoint, fs::Permissions::from_mode(0o600));
            Ok(Self {
                endpoint,
                listener,
                shutdown: Arc::new(AtomicBool::new(false)),
            })
        }

        pub fn endpoint(&self) -> &str {
            &self.endpoint
        }

        pub fn shutdown_handle(&self) -> IpcShutdownHandle {
            IpcShutdownHandle {
                endpoint: self.endpoint.clone(),
                shutdown: Arc::clone(&self.shutdown),
            }
        }

        pub fn accept(&mut self) -> io::Result<Option<IpcStream>> {
            if self.shutdown.load(Ordering::SeqCst) {
                return Ok(None);
            }
            let (stream, _) = self.listener.accept()?;
            if self.shutdown.load(Ordering::SeqCst) {
                return Ok(None);
            }
            Ok(Some(IpcStream(stream)))
        }
    }

    impl Drop for IpcListener {
        fn drop(&mut self) {
            let _ = fs::remove_file(&self.endpoint);
        }
    }

    #[derive(Clone)]
    pub struct IpcShutdownHandle {
        endpoint: String,
        shutdown: Arc<AtomicBool>,
    }

    impl IpcShutdownHandle {
        pub fn shutdown(&self) {
            self.shutdown.store(true, Ordering::SeqCst);
            let _ = UnixStream::connect(&self.endpoint);
        }
    }

    pub fn connect_endpoint(endpoint: &str, _timeout: Duration) -> io::Result<IpcStream> {
        Ok(IpcStream(UnixStream::connect(endpoint)?))
    }
}

pub use platform::{connect_endpoint, IpcListener, IpcShutdownHandle, IpcStream};

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader};
    use std::thread;

    #[test]
    fn local_pipe_round_trip_echo() {
        let ep = default_endpoint();
        let mut listener = IpcListener::bind(&ep).unwrap();
        let shutdown = listener.shutdown_handle();

        let server = thread::spawn(move || {
            if let Ok(Some(mut stream)) = listener.accept() {
                let mut line = String::new();
                let mut reader = BufReader::new(&mut stream);
                reader.read_line(&mut line).unwrap();
                let stream = reader.into_inner();
                stream.write_all(format!("echo:{line}").as_bytes()).unwrap();
                stream.flush().unwrap();
            }
        });

        let mut client = connect_endpoint(&ep, Duration::from_secs(2)).unwrap();
        client.write_all(b"ping\n").unwrap();
        client.flush().unwrap();

        let mut reply = String::new();
        let mut reader = BufReader::new(client);
        reader.read_line(&mut reply).unwrap();
        assert_eq!(reply, "echo:ping\n");

        shutdown.shutdown();
        server.join().unwrap();
    }
}
