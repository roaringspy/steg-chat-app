const logContainer = document.getElementById('log-container');
const clearLogsBtn = document.getElementById('clear-logs-btn');

function displayLog(logItem) {
    if (!logItem) return;

    const entry = document.createElement('div');
    entry.classList.add('log-entry');

    const header = document.createElement('div');
    header.classList.add('log-header');
    
    const timestamp = new Date(logItem.timestamp).toLocaleTimeString();
    header.innerHTML = `<strong>${logItem.title}</strong> - <span>[${timestamp}]</span>`;
    
    const body = document.createElement('pre');
    body.classList.add('log-body');
    body.textContent = JSON.stringify(logItem.data, null, 2);

    entry.appendChild(header);
    entry.appendChild(body);
    logContainer.prepend(entry);
}

window.addEventListener('storage', (e) => {
    if (e.key === 'app_debug_log') {
        const logItem = JSON.parse(e.newValue);
        displayLog(logItem);
    }
});

clearLogsBtn.addEventListener('click', () => {
    logContainer.innerHTML = '';
    localStorage.removeItem('app_debug_log');
});

displayLog(JSON.parse(localStorage.getItem('app_debug_log')));