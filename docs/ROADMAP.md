# MusicSim Geliştirme Yol Haritası ve İyileştirme Raporu

## Tamamlanan Temel (v0.1.0 — Çekirdek Zemin)
- [x] **Faz 0:** npm workspaces monorepo (`apps/web` + 5 ortak paket), katı TypeScript, Vitest test altyapısı, Git deposu.
- [x] **Faz 1 (Çekirdek):** `smplr` (SplendidGrandPiano + GM Soundfont) + çevrimdışı Web Audio sentezleyici + stereo convolution reverb + mikrofon nefes basınç algılayıcı.
- [x] **Faz 2 (Çekirdek):** 5 enstrüman profili, 8-bit üflemeli parmak kombinasyonu (bitmask) motoru, 18 ms geçiş debouncer'ı, kolay & gerçekçi klavye modları.
- [x] **Faz 3 (Çekirdek):** MediaPipe 42 eklem kamera takibi, One Euro Filter pürüzsüzleştirme, piyano hız+histerezis sanal vurma düzlemi, üflemeli parmak bükülme bitmask çıkarıcı, anlık kalibrasyon.
- [x] **Faz 4 (Çekirdek):** Three.js 60 FPS 3D sahne, 5 enstrümanın animasyonlu PBR 3D modelleri, Sanal Stüdyo & şeffaf Kamera AR katman modu, 3D parmak ucu izleri.

## Bir Sonraki Adımlarda Nasıl Geliştirilebilir? (Öncelikli Mühendislik Raporu)
1. **Kamera El Takibini Web Worker + OffscreenCanvas'a Taşıma (Faz 3 İyileştirme):** Şu an `requestAnimationFrame` içinde çalışan MediaPipe tespit döngüsü ayrı bir `Web Worker` içine taşınırsa 3D render ve ses zamanlaması yoğun sahnelerde bile sıfır kare düşüşüyle çalışır.
2. **Üflemeli Enstrümanlar İçin Dudak/Ağız (Embouchure) Takibi:** `@mediapipe/tasks-vision` içindeki `FaceLandmarker` eklenerek kullanıcının mikrofon açmadan da dudak pozisyonuyla üflemeli notaları başlatıp durdurabilmesi sağlanabilir.
3. **Blender'dan Yüksek Detaylı Rigged `.glb` Modeller (Faz 4 İyileştirme):** Prosedürel 3D enstrümanlar yerine `GLTFLoader` + `DRACOLoader` ile gerçekçi vida, yay ve ahşap dokulu profesyonel `.glb` enstrümanlar yüklenebilir; ayrıca 21 eklemli tam 3D sanal eller eklenebilir.
4. **Web MIDI API + Çok Kanallı Kayıt Stüdyosu (Faz 5):** Gerçek MIDI klavye/EWI bağlantısı, metronom, akort cihazı (tuner) ve tarayıcı içi WAV/MIDI kayıt/katmanlama.
5. **Etkileşimli Ders ve Gerçek Enstrüman Pitch Motoru (Faz 6–7):** `opensheetmusicdisplay` ile akan MusicXML notaları, bekleme modu (Wait Mode) ve mikrofondan gerçek piyano/klarnet/flüt/saksafon entonasyon ölçümü.
