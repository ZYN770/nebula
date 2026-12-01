# Nebula

Reproductor de música minimalista para Linux (y pronto Android). Sin anuncios, de código abierto y con ventana transparente.

## Qué trae

- **Tu música local**: agregá carpetas (mp3, flac, ogg, opus, m4a, wav). Lee las etiquetas y las carátulas.
- **Música libre de Jamendo**: explorá por género o buscá. Es legal y sin anuncios.
- **Favoritas, cola, aleatorio y repetir** (todo / una).
- **Personalización**:
  - Fondos animados: noche con estrellas (y estrellas fugaces), nieve, lluvia, luciérnagas y aurora.
  - Transparencia de la ventana, opacidad de los paneles, desenfoque y bordes.
  - Color de acento, tono del fondo y tema claro u oscuro.
  - Fondo de pantalla propio, o la carátula de la canción que está sonando.
  - Modo compacto.
- **Atajos**: `Espacio` reproduce o pausa, `←`/`→` adelanta o atrasa 5 s, `Ctrl+←`/`Ctrl+→` cambia de canción, `Ctrl+F` busca.

## Instalar

En Debian, Ubuntu, Mint o Pop!_OS:

```bash
sudo apt install ./Nebula_0.1.0_amd64.deb
```

En cualquier otra distro, usá el AppImage:

```bash
chmod +x Nebula_0.1.0_amd64.AppImage && ./Nebula_0.1.0_amd64.AppImage
```

## Activar Jamendo

1. Entrá a https://devportal.jamendo.com y creá una cuenta.
2. Andá a *My Account → Create a new app* y copiá el **Client ID**.
3. En Nebula, pegalo en **Personalizar → Jamendo**.

## Blur real del escritorio

La app es transparente: si bajás *Transparencia de la ventana*, ves el escritorio detrás. Para que además se desenfoque:

- **KDE Plasma**: activá *Configuración del sistema → Efectos de escritorio → Desenfoque*. Después creá una regla de ventana para `nebula` con la propiedad *Opacidad activa* o usá el script *Force Blur*.
- **GNOME**: instalá la extensión *Blur my Shell* y activá *Applications*, agregando Nebula.
- **Hyprland**: `windowrulev2 = opacity 0.99, class:^(nebula)$` y `decoration:blur:enabled = true`.

## Compilar desde el código

Necesitás Node 20+, Rust y las dependencias de Tauri:

```bash
sudo apt install libwebkit2gtk-4.1-dev build-essential libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
npm install
npm run tauri dev
npm run tauri build
```

`npm run tauri dev` abre la app en modo desarrollo. `npm run tauri build` genera el `.deb` y el AppImage en `src-tauri/target/release/bundle/`.

## Android (próximo paso)

El proyecto usa Tauri 2, que también compila para Android:

```bash
npm run tauri android init
npm run tauri android build
```

## Licencia

MIT
