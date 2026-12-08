# Open questions (parked)

Dudas aparcadas para no bloquear el desarrollo. Resolver cuando el owner pregunte.

1. **Nombre del repo GitHub** — v1 es `Marcternos`; panel nuevo `marcc1c/marcternos-panel`. ¿Archivar/renombrar v1 más adelante?
2. **Visibilidad del repo** — privado por defecto. ¿Hacerlo público más adelante?
3. **E-mail real del Owner** — seed usa `OWNER_EMAIL` del `.env`; cambiar en producción.
4. **Puerto Minecraft por defecto / rango** — `DEFAULT_MC_PORT` + puerto por instancia; ¿reservar rango en firewall NAS?
5. **HTTPS / reverse proxy** — diferido; con proxy Next same-origin ya se evitan cookies cross-port. TLS externo sigue pendiente.
6. **Grupo Docker en NAS** — puede hacer falta GID `docker` para el socket; probar Synology/QNAP.
7. **Smoke Docker en Windows dev** — si el daemon no está (Docker Desktop apagado), start/stop/create container no se valida en local; sí en NAS Linux.
8. **Dockerode en Windows npipe** — el código asume `DOCKER_SOCKET` tipo Unix; en Windows nativo haría falta `//./pipe/docker_engine` o desarrollar solo vía Linux/NAS/WSL.
9. **API_BASE_URL en producción** — debe ser la URL pública del **panel** (`http://<nas-ip>:3847`) cuando se usa el proxy Next.
10. **Prueba E2E login+start en NAS** — pendiente de ejecución en hardware real del usuario.
11. ~~**Gamerules UI**~~ — hecha en slice 7 (RCON).
12. **RCON password** — hoy se deriva de `AUTH_SECRET`; ¿exponer setting por instancia?
13. **UUIDs reales en ops/whitelist offline** — al editar JSON sin RCON se usa UUID placeholder; online RCON es el camino preferido.
14. ~~**Backups en caliente**~~ — create backup ahora para el servidor con confirmación en UI; restore descomprime solo en servidor y arranca.
15. **Schema en NAS** — la API corre migraciones Drizzle al boot si falta la tabla `user`. En DBs ya creadas con `db:push`, el migrate se omite; para columnas nuevas en entornos push-only sigue haciendo falta `db:push` o una migración nueva.
16. **Edición binaria / archivos >1MB** — el editor de texto corta a 1MB; usar download/upload para binarios grandes.
17. **Cambiar BASE_URL desde UI** — intencionadamente bloqueado; requiere `.env` + reinicio (cookies/auth).
18. **Catálogo Forge/Quilt builds** — hoy se listan versiones de juego Mojang; el loader concreto lo resuelve itzg con `VERSION`/`TYPE`.
19. **Start siempre recrea contenedor** — correcto para aplicar config; arranques algo más lentos. ¿Optimizar a recreate-only-on-config-change?
20. **Addons sin hot-reload** — subir jar no reinicia el mundo; el usuario para/arranca si el software lo requiere.
21. **Gamerules list latency** — consulta RCON en lotes (~50 rules); en hosts lentos la pestaña puede tardar unos segundos.
22. **Preset + grants instance** — en UI, modo preset materializa solo globales; para mezclar preset + scopes por instancia usar modo Grants (custom) y copiar lo necesario.
