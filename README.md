# Katsura

Interfaz web (`katsura.html`) + servidor Node (`server.js`, sin dependencias).
Los videos se guardan en el servidor (`data/`), así que **todos los navegadores y dispositivos ven lo mismo**.

## Probar en tu PC

```bash
KATSURA_KEY=mi-clave node server.js     # Windows (PowerShell): $env:KATSURA_KEY="mi-clave"; node server.js
```

Abre http://localhost:3000. Desde el móvil (misma wifi): `http://IP-DE-TU-PC:3000`.

## Variables

| Variable | Para qué |
|---|---|
| `KATSURA_KEY` | Contraseña para subir, editar y borrar. Cualquiera puede ver y comentar. **Defínela siempre en internet.** |
| `PORT` | Puerto (por defecto 3000) |
| `DATA_DIR` | Carpeta donde se guardan videos y catálogo (por defecto `./data`) |

## Publicarla en internet

Necesitas un hosting con **Node.js y disco persistente** (un VPS, Railway, Render o Fly.io con volumen).
No sirve Netlify, Vercel ni GitHub Pages: no guardan archivos subidos.
Apunta `DATA_DIR` al volumen persistente. Usa HTTPS (lo dan casi todos).
La subida va en trozos de 8 MB con reintentos, así que pasa por proxies con límite de tamaño por petición.

## Formato de video

El navegador reproduce **MP4 (H.264 + AAC)** y WebM. Si tienes MKV, normalmente basta con cambiar el contenedor (rápido, sin recodificar):

```bash
ffmpeg -i episodio.mkv -c copy episodio.mp4
```

## Qué es compartido y qué es personal

- Compartido (servidor): videos, portadas, títulos, descripciones y comentarios.
- Personal (cada navegador): favoritos, "seguir viendo" y perfil.
