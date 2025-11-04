from fastapi import WebSocket
from typing import Dict, List, Optional

class ChatManager:
    def __init__(self):
        self.sessions: Dict[str, List[WebSocket]] = {}

    async def connect(self, websocket: WebSocket, session_id: str) -> bool | None:

        if session_id not in self.sessions:
            self.sessions[session_id] = []
        
        if len(self.sessions[session_id]) >= 2:
            await websocket.close(code=1008, reason="Session is full")
            return None 
        
        self.sessions[session_id].append(websocket)
        return len(self.sessions[session_id]) == 2

    def disconnect(self, websocket: WebSocket, session_id: str):
        if session_id in self.sessions:
            if websocket in self.sessions[session_id]:
                self.sessions[session_id].remove(websocket)
            if not self.sessions[session_id]:
                del self.sessions[session_id]

    async def get_partner(self, websocket: WebSocket, session_id: str) -> Optional[WebSocket]:
        if session_id in self.sessions and len(self.sessions[session_id]) == 2:
            connections = self.sessions[session_id]
            if connections[0] == websocket:
                return connections[1]
            if connections[1] == websocket:
                return connections[0]
        return None

    async def relay_message(self, message: str | bytes, websocket: WebSocket, session_id: str):
        partner = await self.get_partner(websocket, session_id)
        if partner:
            if isinstance(message, str):
                await partner.send_text(message)
            elif isinstance(message, bytes):
                await partner.send_bytes(message)