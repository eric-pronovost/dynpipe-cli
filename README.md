<div align="center">
  <a href="https://dynpipe.com">
    <img src="https://dynpipe.com/brand-icon.png" alt="dynpipe logo" width="84" height="84" style="border-radius: 18px;">
  </a>
  <h1>dynpipe CLI</h1>
  <p><strong>Direct Peer-to-Peer File Transfer &amp; Unix Piping Between Terminals and Web Browsers</strong></p>
  <p>
    <a href="https://dynpipe.com"><strong>Web App (dynpipe.com)</strong></a> &bull;
    <a href="https://dynpipe.com/cli.html"><strong>CLI Downloads</strong></a> &bull;
    <a href="https://dynpipe.com/terminal-to-terminal-file-transfer.html"><strong>Documentation &amp; Guides</strong></a>
  </p>
</div>

---

**dynpipe** is a fast, zero-storage peer-to-peer (P2P) file and stream transfer tool powered by **WebRTC (DTLS/SRTP)**.

Unlike traditional CLI transfer tools (`magic-wormhole`, `croc`, `scp`), **dynpipe bridges the command line and the web browser**: you can send a file from a headless Linux server (`dynpipe send backup.sql.gz`) and let the recipient download it directly in their browser at **[dynpipe.com](https://dynpipe.com)** without installing anything—or receive it in another terminal (`dynpipe receive CODE`).

<p align="center">
  <img src="https://dynpipe.com/dynpipe_cli3.gif" alt="dynpipe Terminal-to-Terminal Demo" width="760">
</p>

## Key Features

- **Zero Cloud Storage:** Files stream directly from peer to peer in memory. Nothing is stored on intermediate servers.
- **Terminal &harr; Browser Interoperability:** Send from a Linux/macOS/Windows terminal and receive in any desktop or mobile web browser at [dynpipe.com](https://dynpipe.com) (or vice versa).
- **True Unix Piping (`stdin` / `stdout`):** Pipe `tar`, `mysqldump`, or log streams across the network without writing temporary files to disk.
- **End-to-End Encrypted &amp; Verified:** Encrypted in transit via WebRTC DTLS with automatic **SHA-256** checksum verification.
- **Automatic Local LAN Speed:** When both devices share a local network (Wi-Fi or Ethernet), WebRTC routes the stream directly over your local router at gigabit speeds.
- **NAT &amp; Firewall Traversal:** Connect machines across different networks without configuring SSH keys, static IPs, or port forwarding.

---

## Installation

### Via npm / npx (macOS Apple Silicon M1–M4, macOS Intel, Linux &amp; Windows)

Requires Node.js 18+:

```bash
# Install globally (provides the `dynpipe` command)
npm install -g dynpipe-cli

# Or run instantly without installing
npx dynpipe-cli send archive.tar.gz
```

### Standalone Binary — Linux (x64 &amp; ARM64 / Raspberry Pi) &amp; macOS (Intel)

Install the standalone binary (no Node.js required) with a single command:

```bash
curl -fsSL https://dynpipe.com/install.sh | sh
```

Or download standalone binaries directly from **[dynpipe.com/cli.html](https://dynpipe.com/cli.html)**:
- [Linux x64 (Intel/AMD)](https://dynpipe.com/downloads/linux-x64/dynpipe)
- [Linux ARM64 (Raspberry Pi / ARM servers)](https://dynpipe.com/downloads/linux-arm64/dynpipe)
- [macOS Intel](https://dynpipe.com/downloads/mac-intel/dynpipe)

### Windows (x64)

- **[Download Windows Installer (.msi)](https://dynpipe.com/downloads/win-x64/dynpipe.msi)** *(automatically adds `dynpipe` to your `PATH`)*
- **[Download Standalone Executable (.exe)](https://dynpipe.com/downloads/win-x64/dynpipe.exe)**

---

## Quick Start &amp; Usage

### 1. Send a file

```bash
$ dynpipe send archive.tar.gz

[+] Secret code generated:  apple4582sun
[+] Receive in Browser:     https://dynpipe.com/#apple4582sun
[+] Receive via CLI:        dynpipe receive apple4582sun
[+] Waiting for recipient to connect...
```

### 2. Receive a file

In another terminal (or open `https://dynpipe.com/#apple4582sun` in any browser):

```bash
$ dynpipe receive apple4582sun
```

### 3. Pipe Unix streams (`stdin` / `stdout`) across the internet

Compress and stream a directory on the fly without creating a temporary archive on disk:

```bash
# Machine 1 (Sender)
$ tar -czf - /var/log | dynpipe

# Machine 2 (Receiver - saves stream to file)
$ dynpipe receive apple4582sun > logs.tar.gz

# Or extract directly on the receiving machine:
$ dynpipe receive apple4582sun | tar -xzf -
```

### 4. Send a quick text snippet or secret

```bash
$ dynpipe msg "export API_TOKEN=xyz987"
```

---

## Build from Source

Requires Node.js 18+:

```bash
npm install
node cli.js send myfile.txt
```

To compile standalone binaries with `pkg`:

```bash
npm run build
```

---

## Guides &amp; Resources

- **[dynpipe Web Application](https://dynpipe.com/)** — Browser-based P2P transfer with QR code support
- **[Terminal-to-Terminal File Transfer Guide](https://dynpipe.com/terminal-to-terminal-file-transfer.html)**
- **[Linux &amp; Windows Local File Sharing](https://dynpipe.com/linux-windows-file-sharing.html)**
- **[Magic Wormhole &amp; Croc Alternative (Web + CLI)](https://dynpipe.com/magic-wormhole-alternative.html)**
- **[Encrypted &amp; Sensitive File Transfer](https://dynpipe.com/secure-file-transfer.html)**

## License

MIT License

