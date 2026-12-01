{
  description = "Nebula: reproductor de música minimalista, transparente y sin anuncios";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs = { self, nixpkgs }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" ];
      forAll = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in
    {
      packages = forAll (pkgs: {
        default = self.packages.${pkgs.stdenv.hostPlatform.system}.nebula;

        nebula = pkgs.rustPlatform.buildRustPackage (finalAttrs: {
          pname = "nebula";
          version = "0.4.0";
          src = ./.;

          cargoRoot = "src-tauri";
          buildAndTestSubdir = finalAttrs.cargoRoot;
          cargoLock.lockFile = ./src-tauri/Cargo.lock;

          # Dependencias de npm leídas directamente de package-lock.json (sin hash).
          npmDeps = pkgs.importNpmLock { npmRoot = ./.; };

          nativeBuildInputs = with pkgs; [
            cargo-tauri.hook
            nodejs
            importNpmLock.npmConfigHook
            pkg-config
            wrapGAppsHook3
          ];

          buildInputs = with pkgs; [
            glib-networking
            openssl
            webkitgtk_4_1
            libsoup_3
            # GStreamer: necesario para reproducir audio en WebKitGTK
            gst_all_1.gstreamer
            gst_all_1.gst-plugins-base
            gst_all_1.gst-plugins-good
            gst_all_1.gst-plugins-bad
            gst_all_1.gst-plugins-ugly
            gst_all_1.gst-libav
          ];

          doCheck = false;

          meta = {
            description = "Reproductor de música minimalista, transparente y sin anuncios";
            homepage = "https://github.com/ZYN770/nebula";
            license = pkgs.lib.licenses.mit;
            mainProgram = "nebula";
            platforms = systems;
          };
        });
      });

      # `nix develop` → entorno para programar Nebula
      devShells = forAll (pkgs: {
        default = pkgs.mkShell {
          inputsFrom = [ self.packages.${pkgs.stdenv.hostPlatform.system}.nebula ];
          packages = with pkgs; [ cargo rustc rust-analyzer cargo-tauri nodejs ];
        };
      });
    };
}
