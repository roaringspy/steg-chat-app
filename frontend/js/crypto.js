const ECDH_PARAMS = { name: "ECDH", namedCurve: "P-256" };
const AES_GCM_PARAMS = { name: "AES-GCM", length: 256 };
const HKDF_PARAMS = {
    name: "HKDF",
    hash: "SHA-256",
    salt: new TextEncoder().encode("secure-stego-chat-salt"),
    info: new TextEncoder().encode("aes-gcm-key-derivation"),
};

async function generateDHKeyPair() {
    return await window.crypto.subtle.generateKey(
        ECDH_PARAMS,
        true,
        ["deriveKey", "deriveBits"]
    );
}

async function exportPublicKey(key) {
    return await window.crypto.subtle.exportKey("jwk", key);
}

async function importPublicKey(jwk) {
    return await window.crypto.subtle.importKey(
        "jwk",
        jwk,
        ECDH_PARAMS,
        true,
        []
    );
}

async function deriveSharedSecret(privateKey, publicKey) {
    return await window.crypto.subtle.deriveBits(
        {
            name: "ECDH",
            public: publicKey,
        },
        privateKey,
        256
    );
}

async function deriveAesKeyFromSharedSecret(sharedSecret) {
    const rootKey = await window.crypto.subtle.importKey(
        "raw",
        sharedSecret,
        { name: "HKDF" },
        false,
        ["deriveKey"]
    );

    return await window.crypto.subtle.deriveKey(
        HKDF_PARAMS,
        rootKey,
        AES_GCM_PARAMS,
        true,
        ["encrypt", "decrypt"]
    );
}

async function encryptMessage(plainText, key) {
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const encodedText = new TextEncoder().encode(plainText);
    
    const ciphertext = await window.crypto.subtle.encrypt(
        {
            name: "AES-GCM",
            iv: iv,
        },
        key,
        encodedText
    );
    
    return { iv, ciphertext };
}

async function decryptMessage(ciphertext, iv, key) {
    const decrypted = await window.crypto.subtle.decrypt(
        {
            name: "AES-GCM",
            iv: iv,
        },
        key,
        ciphertext
    );
    
    return new TextDecoder().decode(decrypted);
}