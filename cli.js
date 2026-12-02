#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { io } = require('socket.io-client');
const { RTCPeerConnection, RTCSessionDescription, RTCIceCandidate } = require('werift');

const SIGNALING_SERVER = process.env.DYNPIPE_SERVER || "https://dynpipe.com";

// Redirect all console.log to console.error to keep stdout clean for binary data
console.log = (...args) => console.error(...args);

let command = process.argv[2];
let arg = process.argv[3];

const isPipedIn = !process.stdin.isTTY;
let isPipedOut = !process.stdout.isTTY;

if (isPipedIn && !command) {
    command = "send";
    arg = "stdin";
}

if (!command) {
    console.log("Usage:");
    console.log("  dynpipe send <filepath> (or pipe data into dynpipe)");
    console.log("  dynpipe receive <code/link> (can be piped to stdout)");
    console.log("  dynpipe msg \"<your text>\" (send simple text)");
    process.exit(1);
}

if (command === 'send' && arg !== 'stdin') {
    if (!fs.existsSync(arg)) {
        console.error(`[-] File not found: ${arg}`);
        process.exit(1);
    }
}

if (command === 'msg' && !arg) {
    console.error("[-] Error: No message provided.");
    process.exit(1);
}

const socket = io(SIGNALING_SERVER);
let peerConnection;
let dataChannel;
let isInitiator = false;
let currentRoomId = null;

// File receiving state
let receiveBuffer = [];
let receivedSize = 0;
let incomingFileMeta = null;
let writeStream = null;
let connectionTimeout;
let receiveHash = null;

function setupWebRTC() {
    peerConnection = new RTCPeerConnection({
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }]
    });

    peerConnection.onicecandidate = ({ candidate }) => {
        if (candidate) {
            socket.emit('ice-candidate', {
                candidate,
                roomId: currentRoomId
            });
        }
    };

    peerConnection.oniceconnectionstatechange = () => {
        const state = peerConnection.iceConnectionState;
        if (state === 'checking' || state === 'connecting') {
            if (!connectionTimeout) {
                connectionTimeout = setTimeout(() => {
                    if (peerConnection.iceConnectionState !== 'connected' && peerConnection.iceConnectionState !== 'completed') {
                        console.log("\n[-] Error: Connection timed out.");
                        console.log("[-] The network (e.g., 5G or strict firewall) blocked the WebRTC connection (STUN failed).");
                        process.exit(1);
                    }
                }, 10000);
            }
        } else if (state === 'connected' || state === 'completed') {
            clearTimeout(connectionTimeout);
        } else if (state === 'failed') {
            console.log("\n[-] Error: P2P negotiation failed.");
            console.log("[-] The network is blocking the WebRTC connection (no TURN server configured).");
            process.exit(1);
        }
    };

    if (isInitiator) {
        dataChannel = peerConnection.createDataChannel("dynpipe");
        setupDataChannel();
    } else {
        peerConnection.ondatachannel = (event) => {
            dataChannel = event.channel;
            setupDataChannel();
        };
    }
}

function setupDataChannel() {
    dataChannel.onopen = () => {
        console.log("[+] P2P connection established successfully.");
        if (isInitiator) {
            if (command === "send") {
                if (isPipedIn && arg === "stdin") {
                    sendStream();
                } else {
                    sendFile(arg);
                }
            } else if (command === "msg") {
                dataChannel.send(JSON.stringify({ type: 'text', content: arg }));
                
                const waitDrain = () => {
                    if (dataChannel.bufferedAmount === 0) {
                        socket.emit('transfer-complete');
                        console.log(`\n[+] Message sent. Waiting for recipient acknowledgment...`);
                        setTimeout(() => {
                            console.log(`\n[-] Warning: No acknowledgment received from recipient, but data was sent.`);
                            process.exit(0);
                        }, 10000);
                    } else {
                        setTimeout(waitDrain, 10);
                    }
                };
                waitDrain();
            }
        }
    };

    dataChannel.onmessage = (event) => {
        // If it's a string, it's JSON control messages or text
        if (typeof event.data === 'string') {
            const data = JSON.parse(event.data);
            if (data.type === 'ack') {
                console.log(`\n[+] Transfer acknowledged by recipient! Success.`);
                process.exit(0);
            } else if (data.type === 'text') {
                if (isPipedOut) {
                    process.stdout.write(data.content);
                } else {
                    console.error(`\n[Text received]`);
                    process.stdout.write(data.content + '\n');
                }
                dataChannel.send(JSON.stringify({ type: 'ack' }));
                setTimeout(() => process.exit(0), 500);
            } else if (data.type === 'file-meta') {
                incomingFileMeta = { name: data.name, size: data.size };
                receiveHash = crypto.createHash('sha256');
                
                // If the sender piped the input, we must ensure the receiver redirects the output.
                // Otherwise, we risk dumping binary garbage to the terminal screen.
                if (incomingFileMeta.name === 'stdin') {
                    if (process.stdout.isTTY) {
                        console.error("\n[-] Error: The sender is piping a continuous stream, but you haven't redirected the output.");
                        console.error("[-] To avoid printing binary data to your screen, please use a redirection:");
                        console.error("[-]   Example: dynpipe receive <code/link> > my_file.out");
                        console.error("[-]   Example: dynpipe receive <code/link> | tar xzf -");
                        process.exit(1);
                    }
                    isPipedOut = true;
                }

                if (!isPipedOut) {
                    let savePath = path.join(process.cwd(), incomingFileMeta.name);
                    let counter = 1;
                    while (fs.existsSync(savePath)) {
                        const ext = path.extname(incomingFileMeta.name);
                        const base = path.basename(incomingFileMeta.name, ext);
                        savePath = path.join(process.cwd(), `${base}(${counter})${ext}`);
                        counter++;
                    }
                    writeStream = fs.createWriteStream(savePath);
                    console.log(`[+] Receiving file: ${path.basename(savePath)} (${(incomingFileMeta.size / 1024 / 1024).toFixed(2)} MB)`);
                } else {
                    console.log(`[+] Output is piped, streaming binary data to stdout...`);
                }
            } else if (data.type === 'file-done') {
                dataChannel.send(JSON.stringify({ type: 'ack' }));
                
                let isCorrupted = false;
                if (incomingFileMeta && incomingFileMeta.size > 0 && receivedSize !== incomingFileMeta.size) {
                    console.error(`\n[-] Error: File size mismatch! Expected ${incomingFileMeta.size} bytes, got ${receivedSize} bytes.`);
                    isCorrupted = true;
                }
                const finalHash = receiveHash ? receiveHash.digest('hex') : null;
                if (data.checksum && finalHash && data.checksum !== finalHash) {
                    console.error(`\n[-] Error: File corrupted! SHA-256 Checksum mismatch.`);
                    isCorrupted = true;
                }

                if (!isPipedOut) {
                    writeStream.end();
                    writeStream.on('finish', () => {
                        if (isCorrupted) {
                            try { fs.unlinkSync(writeStream.path); } catch(e) {}
                            console.error(`[-] File deleted due to integrity failure.`);
                            process.exit(1);
                        } else {
                            console.log(`\n[+] File saved successfully.`);
                            setTimeout(() => process.exit(0), 500);
                        }
                    });
                } else {
                    if (isCorrupted) {
                        console.error(`\n[-] Stream corrupted during transfer.`);
                        process.exit(1);
                    } else {
                        console.log(`\n[+] Stream fully received.`);
                        setTimeout(() => process.exit(0), 500);
                    }
                }
            }
        } else {
            // Binary chunk
            if (receiveHash) receiveHash.update(Buffer.from(event.data));
            if (isPipedOut) {
                process.stdout.write(Buffer.from(event.data));
            } else {
                writeStream.write(Buffer.from(event.data));
            }
            receivedSize += event.data.byteLength;
            if (incomingFileMeta.size > 0) {
                process.stderr.write(`\rProgress: ${((receivedSize / incomingFileMeta.size) * 100).toFixed(1)}%`);
            } else {
                process.stderr.write(`\rReceived: ${(receivedSize / 1024 / 1024).toFixed(2)} MB`);
            }
        }
    };
    
    dataChannel.onclose = () => {
        console.log("\n[-] Connection closed.");
        process.exit(0);
    };
}

async function sendFile(filePath) {
    if (!fs.existsSync(filePath)) {
        console.log(`[-] File not found: ${filePath}`);
        process.exit(1);
    }
    
    const stats = fs.statSync(filePath);
    const fileName = path.basename(filePath);
    console.log(`[+] Sending file: ${fileName} (${(stats.size / 1024 / 1024).toFixed(2)} MB)`);
    
    dataChannel.send(JSON.stringify({ type: 'file-meta', name: fileName, size: stats.size }));
    
    const CHUNK_SIZE = 16384; // 16KB
    const buffer = Buffer.alloc(CHUNK_SIZE);
    let offset = 0;
    const fileHash = crypto.createHash('sha256');
    
    const fd = fs.openSync(filePath, 'r');
    
    // We use a recursive function with setImmediate to prevent blocking the event loop 
    // and wait for the dataChannel bufferedAmount to drop if it gets too high.
    function readSlice() {
        if (dataChannel.bufferedAmount > 1024 * 1024) { // wait if buffer > 1MB
            setTimeout(readSlice, 10);
            return;
        }
        
        const bytesRead = fs.readSync(fd, buffer, 0, CHUNK_SIZE, offset);
        if (bytesRead > 0) {
            // We MUST copy the buffer because fs.readSync will overwrite it in the next iteration
            // before werift has finished asynchronously processing and sending this slice.
            const chunkCopy = Buffer.from(buffer.slice(0, bytesRead));
            fileHash.update(chunkCopy);
            dataChannel.send(chunkCopy);
            offset += bytesRead;
            process.stdout.write(`\rProgress: ${((offset / stats.size) * 100).toFixed(1)}%`);
            setImmediate(readSlice);
        } else {
            fs.closeSync(fd);
            const checksum = fileHash.digest('hex');
            dataChannel.send(JSON.stringify({ type: 'file-done', checksum }));
            
            const waitDrain = () => {
                if (dataChannel.bufferedAmount === 0) {
                    socket.emit('transfer-complete');
                    console.log(`\n[+] File sent. Waiting for recipient acknowledgment...`);
                    setTimeout(() => {
                        console.log(`\n[-] Warning: No acknowledgment received from recipient, but data was sent.`);
                        process.exit(0);
                    }, 10000);
                } else {
                    setTimeout(waitDrain, 10);
                }
            };
            waitDrain();
        }
    }
    readSlice();
}

async function sendStream() {
    console.log(`[+] Sending piped stream...`);
    dataChannel.send(JSON.stringify({ type: 'file-meta', name: 'stdin', size: 0 }));
    
    let sentSize = 0;
    
    process.stdin.on('data', (chunk) => {
        if (dataChannel.bufferedAmount > 1024 * 1024) {
            process.stdin.pause();
            const wait = () => {
                if (dataChannel.bufferedAmount <= 1024 * 1024) {
                    process.stdin.resume();
                } else {
                    setTimeout(wait, 10);
                }
            };
            setTimeout(wait, 10);
        }
        dataChannel.send(chunk);
        sentSize += chunk.length;
        process.stderr.write(`\rSent: ${(sentSize / 1024 / 1024).toFixed(2)} MB`);
    });

    process.stdin.on('end', () => {
        dataChannel.send(JSON.stringify({ type: 'file-done' }));
        
        const waitDrain = () => {
            if (dataChannel.bufferedAmount === 0) {
                socket.emit('transfer-complete');
                console.log("\n[+] Stream fully sent. Waiting for recipient acknowledgment...");
                setTimeout(() => {
                    console.log(`\n[-] Warning: No acknowledgment received from recipient, but data was sent.`);
                    process.exit(0);
                }, 10000);
            } else {
                setTimeout(waitDrain, 10);
            }
        };
        waitDrain();
    });
}

socket.on("connect", () => {
    if (command === "send" || command === "msg") {
        isInitiator = true;
        // Request code
        const protocol = SIGNALING_SERVER.startsWith('https') ? require('https') : require('http');
        const request = protocol.request(`${SIGNALING_SERVER}/api/generate-code`, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                const parsed = JSON.parse(data);
                currentRoomId = parsed.code;
                console.log(`\n[+] Secret code generated:  ${currentRoomId}`);
                console.log(`[+] Receive in Browser:     ${SIGNALING_SERVER}/#${currentRoomId}`);
                console.log(`[+] Receive via CLI:        dynpipe receive ${currentRoomId}`);
                console.log(`[+] Waiting for recipient to connect...\n`);
                socket.emit('join-room', { roomId: currentRoomId, isInitiator: true });
            });
        });
        request.end();
        
    } else if (command === "receive") {
        isInitiator = false;
        const rawCode = arg.includes('#') ? arg.split('#').pop() : arg;
        currentRoomId = rawCode.toLowerCase().replace(/[^a-z0-9]/g, '');
        console.log(`[+] Joining room: ${currentRoomId}...`);
        socket.emit('join-room', { roomId: currentRoomId, isInitiator: false });
    }
});

socket.on('room-error', (msg) => {
    console.log(`[-] ${msg}`);
    process.exit(1);
});

socket.on('user-connected', async () => {
    console.log(`[+] Recipient connected! Negotiating...`);
    setupWebRTC();
    
    if (isInitiator) {
        const offer = await peerConnection.createOffer();
        await peerConnection.setLocalDescription(offer);
        socket.emit('offer', {
            offer: { type: peerConnection.localDescription.type, sdp: peerConnection.localDescription.sdp },
            roomId: currentRoomId
        });
        
        // Start timeout immediately in case ICE state never transitions to checking
        if (!connectionTimeout) {
            connectionTimeout = setTimeout(() => {
                if (peerConnection.iceConnectionState !== 'connected' && peerConnection.iceConnectionState !== 'completed') {
                    console.log("\n[-] Error: Connection timed out.");
                    console.log("[-] The network (e.g., 5G or strict firewall) blocked the WebRTC connection (STUN failed).");
                    process.exit(1);
                }
            }, 10000);
        }
    }
});

socket.on('offer', async (data) => {
    if (!isInitiator) {
        try {
            console.log(`[+] Offer received! Responding...`);
            setupWebRTC();
            await peerConnection.setRemoteDescription({ type: data.offer.type, sdp: data.offer.sdp });
            
            for (const cand of iceCandidateQueue) {
                try {
                    await peerConnection.addIceCandidate(cand);
                } catch(e) {
                    console.error("[-] Error adding queued ICE candidate:", e.message);
                }
            }
            iceCandidateQueue = [];

            const answer = await peerConnection.createAnswer();
            await peerConnection.setLocalDescription(answer);
            socket.emit('answer', {
                answer: { type: peerConnection.localDescription.type, sdp: peerConnection.localDescription.sdp },
                roomId: currentRoomId
            });

            // Start timeout immediately in case ICE state never transitions to checking
            if (!connectionTimeout) {
                connectionTimeout = setTimeout(() => {
                    if (peerConnection.iceConnectionState !== 'connected' && peerConnection.iceConnectionState !== 'completed') {
                        console.log("\n[-] Error: Connection timed out.");
                        console.log("[-] The network (e.g., 5G or strict firewall) blocked the WebRTC connection (STUN failed).");
                        process.exit(1);
                    }
                }, 10000);
            }
        } catch (error) {
            console.error("[-] Error during offer handling:", error);
            process.exit(1);
        }
    }
});

socket.on('answer', async (data) => {
    if (isInitiator) {
        await peerConnection.setRemoteDescription({ type: data.answer.type, sdp: data.answer.sdp });
        for (const cand of iceCandidateQueue) {
            try {
                await peerConnection.addIceCandidate(cand);
            } catch(e) {
                console.error("[-] Error adding queued ICE candidate:", e.message);
            }
        }
        iceCandidateQueue = [];
    }
});

let iceCandidateQueue = [];

socket.on('ice-candidate', async (data) => {
    if (peerConnection && data.candidate) {
        if (!peerConnection.remoteDescription) {
            iceCandidateQueue.push(data.candidate);
        } else {
            try {
                await peerConnection.addIceCandidate(data.candidate);
            } catch(e) {
                console.error("[-] Error adding ICE candidate:", e.message);
            }
        }
    }
});
