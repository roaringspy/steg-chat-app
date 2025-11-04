from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from .connection_manager import ChatManager
import json

app = FastAPI(
    title="Secure Steganographic Chat API",
    description="A WebSocket-based broker for secure, one-to-one chat.",
    version="1.0.0"
)
manager = ChatManager()

@app.get("/")
def read_root():
    return {"status": "API is running"}

@app.websocket("/ws/{session_id}/{user_id}")
async def websocket_endpoint(websocket: WebSocket, session_id: str, user_id: str):
    await websocket.accept()
    
    connection_status = await manager.connect(websocket, session_id)
    
    if connection_status is None:
        return

    if connection_status is True:
        try:
            ready_message = json.dumps({"event": "session_ready", "payload": {"status": "ready"}})
            for client in manager.sessions[session_id]:
                await client.send_text(ready_message)
        except Exception:
            manager.disconnect(websocket, session_id)
            return

    try:
        while True:
            data = await websocket.receive() 
            
            if "text" in data:
                await manager.relay_message(data["text"], websocket, session_id)
            elif "bytes" in data:
                await manager.relay_message(data["bytes"], websocket, session_id)
                
    except WebSocketDisconnect:
        manager.disconnect(websocket, session_id)
        partner = await manager.get_partner(websocket, session_id) 
        if partner:
            await partner.send_text(json.dumps({"event": "partner_disconnected", "payload": {"message": "Your partner has disconnected."}}))
    
    finally:
        manager.disconnect(websocket, session_id)