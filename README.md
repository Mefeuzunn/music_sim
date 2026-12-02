# MusicSim — 3D Sanal Enstrüman, Kamera El Takibi ve Müzik Eğitim Platformu

MusicSim; kullanıcıların ellerinde fiziksel enstrüman olmadan yalnızca **kamera (gerçek zamanlı 42 eklem el/parmak takibi)**, **bilgisayar klavyesi** veya **MIDI** ile 3D enstrüman çalabilmesini ve ilerleyen fazlarda gerçek/sanal enstrümanlarla interaktif müzik eğitimi alabilmesini hedefleyen modüler bir monorepo platformudur.

## Desteklenen İlk 5 Enstrüman
1. **Piyano** (Polifonik, velocity ve sustain pedalı destekli)
2. **Klarnet** (Si bemol, monofonik, 12'li atlama yapan register anahtarlı)
3. **Blok Flüt** (Soprano Barok parmak düzeni)
4. **Yan Flüt** (Boehm sistemi, yatay 3D gövde ve perde kapakları)
5. **Saksafon** (Alto Mi bemol, oktav anahtarlı)

## Monorepo Mimarisi
```text
music_sim/
├── apps/
│   └── web/                     # Vite + React 19 + Tailwind v4 Stüdyo Arayüzü
├── packages/
│   ├── instrument-core/         # Nota matematiği, 8-bit üflemeli parmak motoru, klavye haritası
│   ├── audio-engine/            # smplr (SplendidGrandPiano + GM Soundfont) + Web Audio Synth + Mikrofon Nefes
│   ├── vision-engine/           # MediaPipe HandLandmarker (42 eklem) + One Euro Filter + Jest Motoru
│   ├── scene-3d/                # Three.js PBR 3D enstrümanlar, AR katman modu, 3D parmak izleri
│   └── education-engine/        # Faz 6-7 ders müfredatı ve pitch analiz çekirdeği
└── docs/
    ├── OPEN_SOURCE_ANALYSIS.md  # Analiz edilen GitHub repoları ve kütüphane kararları
    └── ROADMAP.md               # Faz 0-10 uçtan uca geliştirme yol haritası
```

## Kurulum ve Çalıştırma
```bash
npm install
npm run test        # Vitest birim testleri
npm run typecheck   # Tüm monorepo paketlerinde katı TypeScript denetimi
npm run build       # Üretim (production) derlemesi
npm run dev         # Yerel geliştirme sunucusu (http://localhost:5173)
```
