# Açık Kaynak ve GitHub Repo Analizi

Her şeyi sıfırdan yazmak yerine, müzik teknolojisi ve tarayıcı içi bilgisayarlı görü alanındaki en güçlü açık kaynak projeleri analiz edip mimarimize en uygun olanları seçtik.

## 1. Ses Motoru ve Enstrüman Örnekleri (Audio / Sampling)
- **`danigb/smplr`** ([GitHub](https://github.com/danigb/smplr)) — **Entegre Edildi**
  - **Analiz:** Eski `soundfont-player` kütüphanesinin yerini alan modern TypeScript Web Audio örnekleyicisidir. `SplendidGrandPiano` ve General MIDI Soundfont (`clarinet`, `recorder`, `flute`, `alto_sax`) desteğiyle sunucu kurulumu gerektirmeden yüksek kaliteli gerçek enstrüman örnekleri sunar. `velocity`, `fadeTo`, `glideTo` ve temiz bellek yönetimi (`dispose`) içerir.
  - **Kullanımımız:** `packages/audio-engine` içinde birincil ses kaynağı olarak kullanıldı; çevrimdışı durumlar için yerel Web Audio sentezleyici yedek (fallback) katmanı eklendi.
- **`spessasus/spessasynth_lib`** ([GitHub](https://github.com/spessasus/spessasynth_lib)) — **Faz 1.5 / 5 İçin Planlandı**
  - **Analiz:** `AudioWorklet` üzerinde çalışan, tam SF2/SF3/DLS modülatör destekli TypeScript sentezleyici.
  - **Neden İleride:** Kullanıcı kendi özel `.sf2` / `.sf3` stüdyo enstrüman ses bankasını yüklemek istediğinde veya tamamen çevrimdışı masaüstü (Tauri) sürümde dev stüdyo ses kütüphaneleri çalıştıracağımızda `smplr` yanına eklenecek.
- **`WebAudioFonts/webaudiofontplayer`** ([GitHub](https://github.com/WebAudioFonts/webaudiofontplayer)) — **Referans Alındı**
  - **Analiz:** MIDI CC64 (Sustain), CC11 (Expression) ve 64 eşzamanlı ses yönetimi için referans mimari olarak incelendi.

## 2. Bilgisayarlı Görü ve El/Parmak Takibi (Computer Vision)
- **`@mediapipe/tasks-vision` (Google MediaPipe Hand Landmarker)** — **Entegre Edildi**
  - **Analiz:** Tarayıcı içinde WebGPU/WASM ile iki el için toplam 42 adet 3D eklem noktasını gerçek zamanlı çıkarır. Video görüntüsü hiçbir sunucuya gönderilmez (%100 gizlilik ve sıfır sunucu maliyeti).
- **`1eurofilter`** ([npm](https://www.npmjs.com/package/1eurofilter)) — **Entegre Edildi**
  - **Analiz:** Casiez ve ark. (CHI 2012) tarafından geliştirilen adaptif alçak geçiren filtre. Parmak sabitken kamera titremesini (jitter) yok eder, hızlı tuş basışında gecikmeyi minimumda tutar.
- **`parinith-web/Handtracking-Piano`** ([GitHub](https://github.com/parinith-web/Handtracking-Piano)) & **`kunal0230/Virtual_Piano_With_Computer_Vision`** ([GitHub](https://github.com/kunal0230/Virtual_Piano_With_Computer_Vision)) — **Mimari Referans Olarak Analiz Edildi**
  - **Çıkarımlar:** Salt pozisyon kontrolü yerine **parmak dikey hızı (velocity)** + **kalibre edilmiş sanal vurma düzlemi (hit plane)** + **histerezis (release threshold)** yaklaşımının çift tetiklemeyi önlediği doğrulandı ve `packages/vision-engine/src/handTracker.ts` içine uygulandı.

## 3. 3D Modelleme ve Görselleştirme
- **`three` (Three.js)** — **Entegre Edildi**
  - **Analiz:** WebGL2/WebGPU hızlandırmalı, PBR materyal ve gölge destekli endüstri standardı. `packages/scene-3d` çatısı altında framework'ten bağımsız olarak kuruldu; şu an 5 enstrümanın prosedürel animasyonlu 3D modelleri çalışıyor ve Blender'dan gelecek `.glb` (Draco + KTX2) modellerini doğrudan yükleyecek mimariye hazır.

## 4. Gelecek Fazlar İçin Seçilen Açık Kaynaklar (Faz 6–7)
- **`opensheetmusicdisplay` (OSMD)** & **`vexflow`** ([GitHub](https://github.com/vexflow/vexflow)): MusicXML tabanlı canlı akan nota ve etkileşimli ders imleci için.
- **YIN / pYIN & Basic Pitch (ONNX Runtime Web)**: Gerçek fiziksel enstrümanla mikrofondan perde/entonasyon analizi için.
