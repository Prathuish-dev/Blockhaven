# Blockhaven

A browser-based, blocky 3D multiplayer role-playing game, built from scratch.

> **Status:** early development. The features and layout below describe the plan, not a finished game.

## Goals

- **Zero cost** to build and run locally
- **No third-party game engine**: the renderer, physics and networking protocol are written in this repository
- **Modular**: start small and grow one module at a time
- **Server-authoritative**: clients send intentions, the server decides what happens

## Tech stack

| Layer | Technology |
|---|---|
| Client | TypeScript, WebGL2, native ES modules |
| Server | ASP.NET Core (.NET 10) |
| Real-time | WebSockets with a custom message protocol |
| Database | PostgreSQL 18 (via Npgsql) |
| Deployment | Docker Compose |

## Architecture

```
Browser
   |  HTTP + WebSocket
   v
[app]  ASP.NET Core: game files, API, WebSocket, game loop
   |
   v
[db]   PostgreSQL
```

## Project structure

```
blockhaven/
├─ docker-compose.yml
├─ Dockerfile
├─ .env                  # local secrets, not committed
├─ client/
│  ├─ tsconfig.json
│  ├─ public/            # index.html and compiled js
│  └─ src/               # core, net, features
└─ server/
   └─ src/
      ├─ Game.Host/      # startup and module wiring
      ├─ Game.Shared/    # interfaces, events, message types
      └─ Modules/        # Accounts, World, Chat, Inventory
```

## Getting started

These steps will work once the Docker files and source code are in the repository.

1. Install Docker with Docker Compose.
2. Create a `.env` file in the project root:

   ```
   DB_PASSWORD=choose-a-strong-password
   ```

3. Build and start:

   ```bash
   docker compose up --build
   ```

4. Open http://localhost:8080.

## Module rules

- Modules depend on `Game.Shared`, never on each other.
- Each module owns its own database tables.
- Each module registers its services and endpoints through `IGameModule`.
- SQL is always parameterized.
- Passwords are hashed with .NET's built-in PBKDF2, never custom cryptography.

## Roadmap

- [ ] Render a spinning cube with WebGL2
- [ ] Camera, floor, and a character that walks and collides
- [ ] Sync players over WebSockets
- [ ] Chat
- [ ] Login and saved positions
- [ ] Inventory
- [ ] NPCs and quests
