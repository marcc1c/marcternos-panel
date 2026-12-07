# Open questions (parked)

Dudas aparcadas para no bloquear el desarrollo. Resolver cuando el owner pregunte.

1. **Nombre del repo GitHub** — v1 es `Marcternos`; panel nuevo `marcc1c/marcternos-panel`. ¿Archivar/renombrar v1 más adelante?
2. **Visibilidad del repo** — privado por defecto. ¿Hacerlo público más adelante?
3. **E-mail real del Owner** — seed usa `OWNER_EMAIL` del `.env`; cambiar en producción.
4. **Puerto Minecraft por defecto / rango** — por ahora `DEFAULT_MC_PORT` + offset por instancia; ¿reservar un rango fijo en el NAS/firewall?
5. **HTTPS / reverse proxy** — diferido; ya hay `TRUST_PROXY` + `BASE_URL`.
6. **Grupo Docker en NAS** — puede hacer falta mapear el GID de `docker` para el socket; probar en Synology/QNAP concreto.
