# ximg-js

Библиотека кодирования и декодирования изображений в бинарный формат `.ximg` на чистом JavaScript без зависимостей и Web Workers.

## Возможности
- **DCT 8×8 (`mode: 'dct'`):** квантование с дедзоной, субдискретизация цвета `4:2:0` (`chroma: '420'`) или `4:4:4`, группировка коэффициентов по частотным полосам и сглаживание границ блоков при декодировании.
- **Lossless (`mode: 'lossless'`):** обратимое цветовое пространство YCoCg-R (с сохранением альфа-канала), предиктор LOCO-I и разделение старших/младших байтов перед сжатием `deflate`.

## Использование

```javascript
import { XIMG } from './ximg.js';

// Сжатие ImageData в Uint8Array (.ximg)
const bytes = await XIMG.encode(imageData, {
  mode: 'dct',     // 'dct' (по умолчанию) или 'lossless'
  quality: 73,     // 1–100 (по умолчанию 73)
  chroma: '420',   // '420' или '444'
  chromaScale: 1.4
});

// Декодирование обратно в ImageData
const decoded = await XIMG.decode(bytes, true); // второй аргумент — деблокинг (по умолчанию true)
```

## Лицензия
MIT
