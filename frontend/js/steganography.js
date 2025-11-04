// frontend/js/steganography.js

const EOM_DELIMITER = "::EOM::"; // End-of-Message delimiter

/**
 * Creates a simple numeric seed from a string.
 * @param {string} str The session ID.
 * @returns {number} A numeric seed.
 */
function createSeedFromString(str) {
    let seed = 0;
    for (let i = 0; i < str.length; i++) {
        seed = (seed * 31 + str.charCodeAt(i)) | 0; // A simple, fast hash
    }
    return seed;
}

/**
 * Creates a seedable Pseudorandom Number Generator (PRNG) function.
 * Uses a Linear Congruential Generator (LCG).
 * @param {number} seed The initial seed.
 * @returns {function} A function that returns a new pseudorandom number (0 to 1) each time it's called.
 */
function createPrng(seed) {
    // LCG parameters (glibc values)
    const m = 2**31 - 1;
    const a = 1103515245;
    const c = 12345;
    
    return function() {
        seed = (a * seed + c) % m;
        return seed / (m - 1);
    }
}

/**
 * Shuffles an array in place using the Fisher-Yates algorithm and a seeded PRNG.
 * @param {Array<any>} array The array to shuffle.
 * @param {function} prng The seeded PRNG function.
 */
function fisherYatesShuffle(array, prng) {
    let m = array.length, t, i;
    while (m) {
        i = Math.floor(prng() * m--);
        t = array[m];
        array[m] = array[i];
        array[i] = t;
    }
    return array;
}

/**
 * Generates a shuffled list of all available channel indices (R, G, B) for embedding.
 * @param {number} totalPixels The total number of pixels in the image.
 * @param {function} prng The seeded PRNG function.
 * @returns {Array<number>} A shuffled array of pixel channel indices.
 */
function getShuffledChannelIndices(pixelsLength, prng) {
    // We can embed in R, G, B channels (3 channels per 4 bytes in the pixel array)
    let indices = [];
    for (let i = 0; i < pixelsLength; i += 4) {
        indices.push(i);     // R channel
        indices.push(i + 1); // G channel
        indices.push(i + 2); // B channel
    }
    
    return fisherYatesShuffle(indices, prng);
}

/**
 * Embeds data into an image using a key-based (session_id) scattering method.
 * @param {HTMLImageElement} image The carrier image.
 * @param {string} data The data to embed.
 * @param {string} sessionId The session ID to use as a key.
 * @returns {string} The data URL of the new stego-image.
 */
function embedDataInImage(image, data, sessionId) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.width = image.width;
    canvas.height = image.height;
    ctx.drawImage(image, 0, 0);

    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const pixels = imageData.data;

    // 1. Generate the seed and PRNG from the session ID
    const seed = createSeedFromString(sessionId);
    const prng = createPrng(seed);

    // 2. Generate the "pixel map"
    const shuffledIndices = getShuffledChannelIndices(pixels.length, prng);

    // --- START OF DEBUG LOG ---
    logDebug("Steganography: Embedding", {
        sessionId: sessionId,
        generatedSeed: seed,
        totalEmbeddableLocations: shuffledIndices.length,
        first20Locations: shuffledIndices.slice(0, 20)
    });
    // --- END OF DEBUG LOG ---

    const dataToEmbed = data + EOM_DELIMITER;
    let dataBits = "";
    for (let i = 0; i < dataToEmbed.length; i++) {
        dataBits += dataToEmbed.charCodeAt(i).toString(2).padStart(8, '0');
    }

    // 3. Check capacity
    if (dataBits.length > shuffledIndices.length) {
        throw new Error("Image is too small to hold the data.");
    }

    // 4. Embed data using the shuffled map
    for (let i = 0; i < dataBits.length; i++) {
        const bit = parseInt(dataBits[i], 10);
        const pixelIndex = shuffledIndices[i];
        
        // Clear the LSB and set it to the new bit
        pixels[pixelIndex] = (pixels[pixelIndex] & 0xFE) | bit;
    }

    ctx.putImageData(imageData, 0, 0);
    return canvas.toDataURL('image/png');
}

/**
 * Extracts hidden data from a stego-image using the key (session_id).
 * @param {HTMLImageElement} image The stego-image.
 * @param {string} sessionId The session ID key.
 * @returns {string} The extracted data.
 */
function extractDataFromImage(image, sessionId) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.width = image.width;
    canvas.height = image.height;
    ctx.drawImage(image, 0, 0);

    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const pixels = imageData.data;

    const seed = createSeedFromString(sessionId);
    const prng = createPrng(seed);


    const shuffledIndices = getShuffledChannelIndices(pixels.length, prng);

    logDebug("Steganography: Extracting", {
        sessionId: sessionId,
        generatedSeed: seed,
        totalEmbeddableLocations: shuffledIndices.length,
        first20Locations: shuffledIndices.slice(0, 20)
    });

    let extractedBits = "";
    let extractedChars = "";
    let byte = "";

    for (let i = 0; i < shuffledIndices.length; i++) {
        const pixelIndex = shuffledIndices[i];
        extractedBits += (pixels[pixelIndex] & 1).toString();
        byte += (pixels[pixelIndex] & 1).toString();

        if (byte.length === 8) {
            extractedChars += String.fromCharCode(parseInt(byte, 2));
            byte = "";
            
            const eomIndex = extractedChars.indexOf(EOM_DELIMITER);
            if (eomIndex !== -1) {
                return extractedChars.substring(0, eomIndex);
            }
        }
    }

    throw new Error("No hidden message found or message is corrupt.");
}