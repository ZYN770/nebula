# Nebula

![Estado: en desarrollo](https://img.shields.io/badge/estado-en%20desarrollo-orange?style=flat-square)
![Hecho con Claude Code](https://img.shields.io/badge/hecho%20con-Claude%20Code-D97757?style=flat-square)
![Licencia MIT](https://img.shields.io/badge/licencia-MIT-blue?style=flat-square)
![Linux](https://img.shields.io/badge/Linux-NixOS%20%7C%20Debian%20%7C%20AppImage-4493F8?style=flat-square)

Reproductor de música minimalista para Linux (y pronto Android). Sin anuncios, de código abierto y con ventana transparente.

> [!NOTE]
> **Proyecto en desarrollo.** Nebula está hecho con IA usando [Claude Code](https://claude.com/claude-code), de Anthropic. Todavía es una versión temprana (0.1), así que puede tener errores y algunas cosas van a cambiar. Si encontrás un problema, abrí un *issue*.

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

### NixOS

Con flakes activados, para probarla sin instalar:

```bash
nix run github:ZYN770/nebula
```

Para instalarla en el sistema, agregá el input en tu `flake.nix`:

```nix
inputs.nebula.url = "github:ZYN770/nebula";
```

Y en tu `configuration.nix` (o en `home.packages` si usás Home Manager):

```nix
environment.systemPackages = [ inputs.nebula.packages.${pkgs.stdenv.hostPlatform.system}.default ];
```

Después: `sudo nixos-rebuild switch --flake .`

## Activar Jamendo

1. Entrá a https://devportal.jamendo.com y creá una cuenta.
2. Andá a *My Account → Create a new app* y copiá el **Client ID**.
3. En Nebula, pegalo en **Personalizar → Jamendo**.

## Blur real del escritorio

La app es transparente: si bajás *Personalizar → Transparencia de la ventana*, ves el escritorio detrás. Para que además se desenfoque:

### Hyprland

Hyprland desenfoca solo las ventanas transparentes, así que normalmente funciona sin hacer nada. Revisá que tengas esto en `~/.config/hypr/hyprland.conf`:

```ini
decoration {
    blur {
        enabled = true
        size = 8
        passes = 3
    }
}
```

La ventana se llama `nebula`. Lo podés confirmar con `hyprctl clients | grep -i nebula`.

### GNOME

1. Instalá la extensión **Blur my Shell** (desde extensions.gnome.org o con el Gestor de extensiones).
2. En sus ajustes, andá a la pestaña **Applications** y activala.
3. En **Whitelist** agregá `nebula`, o usá el botón para elegir la ventana con el mouse.
4. En Nebula, bajá la transparencia de la ventana a 0.2–0.4.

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

## Hoja de ruta

- [x] Reproductor para Linux con música local y Jamendo
- [x] Transparencia, blur y fondos animados
- [x] Paquete para NixOS (flake)
- [ ] Probar la compilación en NixOS
- [ ] Versión para Android
- [ ] Listas de reproducción propias
- [ ] Letras de canciones
- [ ] Ecualizador

## Créditos

Desarrollado con IA usando [Claude Code](https://claude.com/claude-code).

## Licencia

MIT
