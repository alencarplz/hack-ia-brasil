# Frontend: Copiloto de Visita Domiciliar ACS

React + Vite + TypeScript. Usa a API do backend em `VITE_API_URL` (padrão `/api`, via proxy do Vite para `http://localhost:8000`).

```bash
cd frontend
npm install
npm run dev   # http://localhost:5173
```

Telas: `/` (painel da UBS), `/registrar` (relato por áudio ou texto) e `/visitas/:id` (ficha, alertas explicados, antes × agora, validação).
