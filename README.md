# UATF CyberLab — Ingeniería Social y Ciberdefensa

Aplicación web interactiva por QR respaldada en la nube con **Supabase** (PostgreSQL + Realtime + Storage + RLS), lista para desplegar en **GitHub Pages** sin archivos `.env`.

## ¿Cómo funciona desde distintas redes (sin `.env`)?

1. **No requiere archivo `.env`**: GitHub Pages es hosting estático y toda la conexión pública a Supabase ya está configurada en `public/config.js` (`supabaseUrl` y `supabaseKey` publishable protegida por RLS).
2. **El Código QR se adapta automáticamente**: Al abrir tu link de GitHub Pages (`https://TU_USUARIO.github.io/TU_REPO/`), la app detecta su propia URL pública en Internet (`window.location.origin + ruta`) y genera el QR apuntando a `https://TU_USUARIO.github.io/TU_REPO/join.html?src=qr`.
3. **Acceso universal**: Como tanto GitHub Pages como Supabase están en la nube con HTTPS, cualquier persona conectada a datos móviles (4G/5G) o Wi-Fi distinto se une en tiempo real al instante.

## Subir a GitHub y Desplegar con GitHub Pages

1. Crea un repositorio en GitHub.
2. En esta carpeta ejecuta:
   ```bash
   git add .
   git commit -m "App interactiva UATF Ingenieria Social"
   git branch -M main
   git remote add origin https://github.com/TU_USUARIO/TU_REPO.git
   git push -u origin main
   ```
3. En GitHub ve a **Settings → Pages → Build and deployment → Source** y selecciona **GitHub Actions**.
4. Tu app quedará publicada automáticamente en `https://TU_USUARIO.github.io/TU_REPO/`.
