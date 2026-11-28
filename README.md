# MUBZ AI — Intelligent Search & AI Assistant

MUBZ AI combines web-grounded intelligent search, conversational AI, an interactive coding assistant, verified image discovery, an ideas/notes library, and non-destructive project checkpoint version control.

## Project Structure

- `server.ts` — Express server entry point with Vite dev middleware, rate-limited AI routes, SQLite persistence, and Git status inspection.
- `server/db.ts` — SQLite schema (`better-sqlite3`) for users, sessions, conversations, messages, saved ideas, and version checkpoints.
- `server/ai.ts` — Server-side `@google/genai` integration (`gemini-4-hydrogen` with Google Search grounding and structured code analysis) and Wikimedia/Wikipedia verified image search.
- `src/App.tsx` — Main React application shell and workspace state.
- `src/components/` — Modular UI components (`Sidebar`, `TopBar`, `HomeHero`, `Composer`, `MessageView`, `CodeLabView`, `VersionsView`, `LibraryView`, `ExploreView`, `AuthModal`).
- `src/utils/` — Pure, unit-tested logic for checkpoint undo/redo, line diffs, URL safety, and conversation/idea filtering.

## Local Setup (VS Code)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and add your Gemini API key:
   ```env
   GEMINI_API_KEY="your_api_key_here"
   APP_URL="http://localhost:3000"
   ```
3. Run unit tests:
   ```bash
   npx --yes tsx --test src/utils/versionHistory.test.ts src/utils/workspaceLogic.test.ts
   ```
4. Start the development server:
   ```bash
   npm run dev
   ```
5. Open `http://localhost:3000` in your browser.
