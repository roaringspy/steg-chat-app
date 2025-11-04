// --- State Management ---
let ws = null;
let sessionId = null;
let userId = `user_${Math.random().toString(36).substr(2, 9)}`;
let dhKeyPair = null;
let sharedAesKey = null;

// --- DOM Element References ---
const sessionContainer = document.getElementById('session-container');
const chatContainer = document.getElementById('chat-container');
const createSessionBtn = document.getElementById('create-session-btn');
const joinSessionBtn = document.getElementById('join-session-btn');
const sendBtn = document.getElementById('send-btn');
const sessionIdInput = document.getElementById('session-id-input');
const currentSessionIdDisplay = document.getElementById('current-session-id');
const chatSessionIdDisplay = document.getElementById('chat-session-id');
const statusBar = document.getElementById('status-bar');
const messageList = document.getElementById('message-list');
const messageInput = document.getElementById('message-input');
const imageInput = document.getElementById('image-input');
const imagePreview = document.getElementById('image-preview');

// --- Helper Functions ---
function logStatus(message) {
    console.log(message);
    statusBar.textContent = `Status: ${message}`;
}

function displayMessage(secretText, imageUrl, sender = 'Partner') {
    const messageElement = document.createElement('div');
    messageElement.classList.add('message');
    
    if (sender === 'You') {
        messageElement.classList.add('sent');
    } else {
        messageElement.classList.add('received');
    }

    const hasSecret = secretText && secretText.length > 0;
    const hasImage = imageUrl && imageUrl.length > 0;

    // --- Text-Only Message ---
    if (hasSecret && !hasImage) {
        messageElement.classList.add('text-only');
        messageElement.textContent = secretText;
    } 
    // --- Steganographic Image Message ---
    else if (hasImage) {
        if (hasSecret) {
            // Create header with toggle button
            const header = document.createElement('div');
            header.classList.add('message-header');
            header.textContent = 'Secret Message';
            
            const toggle = document.createElement('span');
            toggle.classList.add('toggle-secret');
            toggle.title = 'Show/Hide Message';
            toggle.textContent = '🔒';
            header.appendChild(toggle);
            messageElement.appendChild(header);

            // Create the hidden text container
            const textElement = document.createElement('div');
            textElement.classList.add('secret-text');
            textElement.textContent = secretText;
            messageElement.appendChild(textElement);
        }

        // Add the image
        const imageElement = document.createElement('img');
        imageElement.src = imageUrl;
        imageElement.classList.add('message-image');
        if (hasSecret) {
            imageElement.style.marginTop = '8px';
        }
        messageElement.appendChild(imageElement);
    }
    
    messageList.appendChild(messageElement);
    messageList.scrollTop = messageList.scrollHeight;
}

function arrayBufferToBase64(buffer) {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary);
}

function base64ToArrayBuffer(base64) {
    const binary_string = window.atob(base64);
    const len = binary_string.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        bytes[i] = binary_string.charCodeAt(i);
    }
    return bytes.buffer;
}

function showChatInterface() {
    sessionContainer.classList.remove('session-active');
}

// --- WebSocket Logic ---
function connectWebSocket() {
    const wsUrl = `ws://127.0.0.1:8000/ws/${sessionId}/${userId}`;
    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
        logStatus(`Connected. Waiting for partner...`);
        logDebug("WebSocket: Opened", { sessionId, userId });
        showChatInterface();
    };

    ws.onmessage = (event) => {
        if (typeof event.data === 'string') {
            const data = JSON.parse(event.data);
            logDebug("WebSocket: JSON Message Received", { event: data.event, payload: data.payload });
            switch (data.event) {
                case 'session_ready':
                    handleSessionReady();
                    break;
                case 'key_exchange':
                    handleKeyExchange(data.payload);
                    break;
                case 'secure_message':
                    handleSecureMessage(data.payload);
                    break;
                case 'partner_disconnected':
                    logStatus('Partner disconnected. Session ended.');
                    logDebug("WebSocket: Partner Disconnected", {});
                    sendBtn.disabled = true;
                    if(ws) ws.close();
                    break;
            }
        } else if (event.data instanceof Blob) {
            logDebug("WebSocket: Blob Message Received", { size: event.data.size, type: event.data.type });
            handleStegoImage(event.data);
        }
    };

    ws.onclose = () => {
        logStatus('Disconnected. Please refresh to start a new session.');
        logDebug("WebSocket: Closed", {});
        sendBtn.disabled = true;
        dhKeyPair = null;
        sharedAesKey = null;
    };

    ws.onerror = (error) => {
        console.error('WebSocket Error:', error);
        logStatus('Connection error.');
        logDebug("WebSocket: Error", { error });
        alert('Could not connect to session. It may be full or invalid.');
        sessionContainer.classList.add('session-active');
    };
}

// --- Cryptographic Handlers ---
async function handleSessionReady() {
    logStatus('Partner joined. Performing secure handshake...');
    try {
        dhKeyPair = await generateDHKeyPair();
        const publicKeyJwk = await exportPublicKey(dhKeyPair.publicKey);
        
        logDebug("Crypto: Generated ECDH Key Pair", {
            publicKey: publicKeyJwk
        });

        ws.send(JSON.stringify({
            event: 'key_exchange',
            payload: { publicKey: publicKeyJwk }
        }));
    } catch (error) {
        console.error('Key exchange init error:', error);
        logStatus('Handshake failed.');
    }
}

async function handleKeyExchange(payload) {
    try {
        if (!dhKeyPair) {
            dhKeyPair = await generateDHKeyPair();
            const publicKeyJwk = await exportPublicKey(dhKeyPair.publicKey);
            
            logDebug("Crypto: Generated ECDH Key Pair (Receiver)", {
                publicKey: publicKeyJwk
            });

            ws.send(JSON.stringify({
                event: 'key_exchange',
                payload: { publicKey: publicKeyJwk }
            }));
        }
        
        const partnerPublicKey = await importPublicKey(payload.publicKey);
        const rawSharedSecret = await deriveSharedSecret(dhKeyPair.privateKey, partnerPublicKey);
        sharedAesKey = await deriveAesKeyFromSharedSecret(rawSharedSecret);
        
        logDebug("Crypto: Key Exchange Complete", {
            partnerPublicKey: payload.publicKey,
            rawSharedSecret_Base64: arrayBufferToBase64(rawSharedSecret),
            finalAesKey: "Opaque CryptoKey object (cannot be logged)"
        });

        logStatus('Secure connection established. Ready to chat.');
        updateSendButtonState();
        
    } catch (error) {
        console.error('Key derivation error:', error);
        logStatus('Handshake failed.');
        logDebug("Crypto: Key Exchange FAILED", { error: error.message });
    }
}

// --- Message Handlers ---
async function sendMessage() {
    const text = messageInput.value;
    const imageFile = imageInput.files[0];
    
    if (!sharedAesKey) {
        alert('Secure session not yet established.');
        return;
    }
    if (!text && !imageFile) {
        alert('Please type a message or select an image to send.');
        return;
    }

    sendBtn.disabled = true;

    // --- Steganography Flow ---
    if (imageFile) {
        logStatus('Encrypting and embedding message...');
        try {
            const { iv, ciphertext } = await encryptMessage(text, sharedAesKey);
            const dataToEmbed = JSON.stringify({
                iv: arrayBufferToBase64(iv),
                ciphertext: arrayBufferToBase64(ciphertext)
            });

            logDebug("Crypto: Encrypted Stego Message", {
                plaintext: text,
                iv_Base64: arrayBufferToBase64(iv),
                ciphertext_Base64: arrayBufferToBase64(ciphertext),
                jsonToEmbed: dataToEmbed
            });

            const reader = new FileReader();
            reader.onload = (e) => {
                const image = new Image();
                image.onload = () => {
                    try {
                        const stegoDataURL = embedDataInImage(image, dataToEmbed, sessionId);
                        
                        fetch(stegoDataURL)
                            .then(res => res.blob())
                            .then(blob => {
                                ws.send(blob);
                                logDebug("WebSocket: Sending Blob", { size: blob.size, type: blob.type });
                                logStatus('Secure connection established.');
                                displayMessage(text, stegoDataURL, 'You');
                                resetInputs();
                            });
                    } catch (embedError) {
                        console.error('Embedding error:', embedError);
                        logStatus(`Error: ${embedError.message}`);
                        logDebug("Steganography: FAILED", { error: embedError.message });
                        alert(`Error: ${embedError.message}`);
                        updateSendButtonState();
                    }
                };
                image.src = e.target.result;
            };
            reader.readAsDataURL(imageFile);
            
        } catch (encryptError) {
            console.error('Encryption error:', encryptError);
            logStatus('Encryption failed.');
            logDebug("Crypto: Encryption FAILED", { error: encryptError.message });
            updateSendButtonState();
        }
    } 
    // --- Text-Only Flow ---
    else if (text) {
        logStatus('Encrypting secure message...');
        try {
            const { iv, ciphertext } = await encryptMessage(text, sharedAesKey);
            const payload = {
                iv: arrayBufferToBase64(iv),
                ciphertext: arrayBufferToBase64(ciphertext)
            };
            
            logDebug("Crypto: Encrypted Text-Only Message", {
                plaintext: text,
                iv_Base64: payload.iv,
                ciphertext_Base64: payload.ciphertext
            });
            
            ws.send(JSON.stringify({ event: 'secure_message', payload: payload }));
            logStatus('Secure connection established.');
            displayMessage(text, null, 'You');
            resetInputs();

        } catch (encryptError) {
            console.error('Encryption error:', encryptError);
            logStatus('Encryption failed.');
            logDebug("Crypto: Encryption FAILED", { error: encryptError.message });
            updateSendButtonState();
        }
    }
}

async function handleStegoImage(imageBlob) {
    logStatus('New steganographic image received. Decrypting...');

    // START OF CORRECTED FIX
    // First, read the raw binary data from the received (typeless) blob
    const buffer = await imageBlob.arrayBuffer();
    // Now, create a new, clean blob from that data, with the correct type
    const typedBlob = new Blob([buffer], { type: 'image/png' });
    // Create the URL from the new, valid blob
    const imageUrl = URL.createObjectURL(typedBlob);
    // END OF CORRECTED FIX
    
    const image = new Image();
    
    image.onload = async () => {
        try {
            const extractedJson = extractDataFromImage(image, sessionId);
            const { iv: ivBase64, ciphertext: ciphertextBase64 } = JSON.parse(extractedJson);
            const iv = base64ToArrayBuffer(ivBase64);
            const ciphertext = base64ToArrayBuffer(ciphertextBase64);
            
            logDebug("Crypto: Decrypting Stego Message", {
                extractedJson: extractedJson,
                iv_Base64: ivBase64,
                ciphertext_Base64: ciphertextBase64
            });

            const decryptedText = await decryptMessage(ciphertext, iv, sharedAesKey);
            logDebug("Crypto: Decryption SUCCESS", { decryptedText: decryptedText });

            displayMessage(decryptedText, imageUrl);
            logStatus('Secure connection established.');
            
        } catch (error) {
            console.error('Decryption/Extraction error:', error);
            logStatus('Failed to decrypt or extract message.');
            logDebug("Crypto: Decryption/Extraction FAILED", { error: error.message });
            displayMessage(null, imageUrl, 'Partner');
        }
    };
    image.src = imageUrl;
}

async function handleSecureMessage(payload) {
    logStatus('New secure message received. Decrypting...');
    try {
        const { iv: ivBase64, ciphertext: ciphertextBase64 } = payload;
        const iv = base64ToArrayBuffer(ivBase64);
        const ciphertext = base64ToArrayBuffer(ciphertextBase64);

        logDebug("Crypto: Decrypting Text-Only Message", {
            iv_Base64: ivBase64,
            ciphertext_Base64: ciphertextBase64
        });

        const decryptedText = await decryptMessage(ciphertext, iv, sharedAesKey);
        logDebug("Crypto: Decryption SUCCESS", { decryptedText: decryptedText });
        
        displayMessage(decryptedText, null);
        logStatus('Secure connection established.');
        
    } catch (error) {
        console.error('Decryption error:', error);
        logStatus('Failed to decrypt message.');
        logDebug("Crypto: Decryption FAILED", { error: error.message });
    }
}

function resetInputs() {
    messageInput.value = '';
    imageInput.value = '';
    imagePreview.textContent = '';
    sendBtn.disabled = true;
}

function updateSendButtonState() {
    const hasText = messageInput.value.length > 0;
    const hasImage = imageInput.files.length > 0;
    if ((hasText || hasImage) && sharedAesKey) {
        sendBtn.disabled = false;
    } else {
        sendBtn.disabled = true;
    }
}

// --- UI Event Listeners ---
createSessionBtn.addEventListener('click', () => {
    sessionId = `session_${Math.random().toString(36).substr(2, 9)}`;
    currentSessionIdDisplay.textContent = sessionId;
    chatSessionIdDisplay.textContent = sessionId;
    sessionIdInput.value = sessionId;
    connectWebSocket();
});

joinSessionBtn.addEventListener('click', () => {
    const inputId = sessionIdInput.value.trim();
    if (inputId) {
        sessionId = inputId;
        chatSessionIdDisplay.textContent = sessionId;
        connectWebSocket();
    } else {
        alert('Please enter a Session ID to join.');
    }
});

sendBtn.addEventListener('click', sendMessage);

messageInput.addEventListener('input', updateSendButtonState);

imageInput.addEventListener('change', () => {
    if (imageInput.files.length > 0) {
        imagePreview.textContent = imageInput.files[0].name;
    } else {
        imagePreview.textContent = '';
    }
    updateSendButtonState();
});

messageList.addEventListener('click', (e) => {
    if (e.target.classList.contains('toggle-secret')) {
        const secretText = e.target.closest('.message').querySelector('.secret-text');
        if (secretText) {
            secretText.classList.toggle('visible');
        }
    }
});