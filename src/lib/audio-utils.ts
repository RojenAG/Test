/**
 * Converts a Float32Array of PCM data to a Base64 encoded string of 16-bit PCM.
 */
export function float32ToPcmBase64(float32Array: Float32Array): string {
    const buffer = new ArrayBuffer(float32Array.length * 2);
    const view = new DataView(buffer);
    for (let i = 0; i < float32Array.length; i++) {
        // Clamp value between -1 and 1
        const s = Math.max(-1, Math.min(1, float32Array[i]));
        // Convert to 16-bit signed integer
        view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
    }
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}

/**
 * Decodes a Base64 string of 16-bit PCM back into a Float32Array.
 */
export function pcmBase64ToFloat32(base64: string): Float32Array {
    const binary = atob(base64);
    const buffer = new ArrayBuffer(binary.length);
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    const view = new DataView(buffer);
    const float32 = new Float32Array(binary.length / 2);
    for (let i = 0; i < float32.length; i++) {
        float32[i] = view.getInt16(i * 2, true) / 0x7FFF;
    }
    return float32;
}
