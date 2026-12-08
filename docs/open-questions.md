# Open questions (parked)

Dudas aparcadas para no bloquear el desarrollo. Resolver cuando el owner pregunte.

1. **Nombre del repo GitHub** — v1 es `Marcternos`; panel nuevo `marcc1c/marcternos-panel`. ¿Archivar/renombrar v1 más adelante?
2. **Visibilidad del repo** — privado por defecto. ¿Hacerlo público más adelante?
3. **E-mail real del Owner** — seed usa `OWNER_EMAIL` del `.env`; cambiar en producción.
4. **Puerto Minecraft por defecto / rango** — por ahora `DEFAULT_MC_PORT` (+ asignación por instancia); ¿reservar un rango fijo en el NAS/firewall?
5. **HTTPS / reverse proxy** — diferido; ya hay `TRUST_PROXY` + `BASE_URL`. Ideal: mismo origen panel+API detrás del proxy para cookies.
6. **Grupo Docker en NAS** — puede hacer falta mapear el GID de `docker` para el socket; probar en Synology/QNAP concreto.
7. **Cookies cross-port** — panel `:3847` → API `:3848` con `SameSite=lax` + `credentials`. Validar en el NAS real (IP); si falla, unificar detrás de proxy o `SameSite=none`+HTTPS.
8. **Prueba E2E pendiente** — en el entorno de desarrollo Windows no había Docker daemon ni Postgres levantados; start/stop Docker y login real quedan por verificar en el NAS.
9. **API_BASE_URL en producción** — debe ser la URL alcanzable por el navegador hacia la API (`http://<nas-ip>:3848` o la del proxy).
