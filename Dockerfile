# Stage 1: compile TypeScript client
FROM node:24-alpine AS client-build
RUN npm install --no-audit --no-fund -g typescript
WORKDIR /src/client
COPY client/tsconfig.json ./
COPY client/src/ ./src/
COPY client/public/ ./public/
RUN tsc -p tsconfig.json

# Stage 2: publish ASP.NET Core server
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS server-build
WORKDIR /src
COPY server/src/Game.Host/Game.Host.csproj server/src/Game.Host/
RUN dotnet restore server/src/Game.Host/Game.Host.csproj
COPY server/ server/
RUN dotnet publish server/src/Game.Host/Game.Host.csproj \
    --configuration Release \
    --no-restore \
    --output /app/publish \
    /p:UseAppHost=false

# Stage 3: runtime image
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
ENV ASPNETCORE_HTTP_PORTS=8080
COPY --from=server-build /app/publish ./
COPY --from=client-build /src/client/public ./wwwroot
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "Game.Host.dll"]
