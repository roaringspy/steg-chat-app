/**
 * Logs a debug message to localStorage to be picked up by the debug window.
 * @param {string} title - The title of the log entry.
 * @param {any} data - The data (object, string, etc.) to log.
 */
function logDebug(title, data) {
    try {
        const logItem = {
            title: title,
            data: data,
            timestamp: new Date().toISOString()
        };
        localStorage.setItem('app_debug_log', JSON.stringify(logItem));
    } catch (e) {
        console.error("Failed to write to localStorage for debug:", e);
    }
}