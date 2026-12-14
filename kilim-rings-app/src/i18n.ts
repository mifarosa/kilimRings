export type Lang = 'tr' | 'en';

const tr = {
  tagline: 'Sana özel desen, dostum!', play: 'Oyna', cont: 'Devam et', collection: 'Koleksiyon',
  settings: 'Ayarlar', sound: 'Ses', haptic: 'Titreşim', assist: 'Doğru halkayı göster',
  contrast: 'Büyük desen işaretleri', language: 'Dil', reset: 'İlerlemeyi sıfırla', close: 'Tamam',
  hint: 'İpucu', undo: 'Geri al', restart: 'Baştan', moves: 'Hamle', par: 'Hedef hamle', target: 'Hedef',
  level: 'Seviye', pano: 'Pano', next: 'Sonraki seviye', replay: 'Tekrar', won: 'Güzel desen!',
  allDone: 'Hepsini tamamladın! Tekrar oynayabilirsin.',
  t_drag: 'Halkayı parmağınla çevir. Desenleri sağ üstteki "Hedef" ile eşleştir.',
  t_link: 'Altın köprü: bağlı halkalar. Biri dönünce diğeri ters yöne döner.',
  t_lock: 'Kilitli halka dönmez. Diğerlerini ona göre ayarla.',
  t_group: 'Köprüyle bağlı halkaların hepsi birlikte döner.',
  t_chain: 'Köprüler zincirleme: bir halkayı çevirmek, yerine oturttuğun başka halkayı bozabilir. Sıranı planla.',
  rule: 'Kural', r_once: 'Her halkaya tek hak', r_lockon: 'Oturan halka kilitlenir', rights: 'Kalan hak',
  t_once: 'Her halkayı yalnızca bir kez çevirebilirsin. Önce planla, sonra çevir; geri alma var.',
  t_lockon: 'Yerine oturan halka kilitlenir. Köprüyle bağlı kilitli halka, partnerini de durdurur.',
  usedRing: 'Bu halkayı zaten çevirdin', pinnedRing: 'Bağlı halka kilitli, bu halka dönmez',
  stuck: 'Sıkıştın! Geri al ya da baştan başla.',
  goal: 'Amaç', peek: 'Bak', listen: 'Dinle',
  m_path: 'Topa göbekten dışarı bir koridor aç', m_neighbor: 'Komşu halkalarda aynı renk yan yana gelmesin (kırmızı noktalar çakışma)',
  m_ray: 'Her ışın (merkezden dışa hat) tek renk olsun', m_mirror: 'Her halka sol-sağ simetrik olsun',
  m_memory: 'Hedefi ezberle, sonra kur. Hedef kısa görünür', m_sound: 'Melodiyi dinle; çizgideki renklerin notalarıyla eşleştir',
  chapters: ['Kilim', 'Çini', 'Ebru', 'Mozaik', 'Atölye (deneme)', 'Modlar (deneme)'],
  h_ring: 'halkayı', h_cw: 'adım saat yönünde çevir', h_ccw: 'adım saat yönünün tersine çevir',
  ringNames: ['Dış', '2.', '3.', '4.', 'İç'], locked: 'Bu halka kilitli', resetAsk: 'İlerleme silinsin mi? Tekrar dokun.',
  back: 'Geri', loading: 'Hazırlanıyor…', targetZoom: 'Hedef deseni büyüt', tapToClose: 'Kapatmak için dokun',
};

const en: typeof tr = {
  tagline: 'Special pattern for you, my friend!', play: 'Play', cont: 'Continue', collection: 'Collection',
  settings: 'Settings', sound: 'Sound', haptic: 'Haptics', assist: 'Show correct rings',
  contrast: 'Large pattern marks', language: 'Language', reset: 'Reset progress', close: 'Done',
  hint: 'Hint', undo: 'Undo', restart: 'Restart', moves: 'Moves', par: 'Target moves', target: 'Target',
  level: 'Level', pano: 'Panel', next: 'Next level', replay: 'Replay', won: 'Beautiful pattern!',
  allDone: 'You finished everything! Replay any level.',
  t_drag: 'Drag a ring with your thumb. Match the patterns to the "Target" at top right.',
  t_link: 'Golden bridge: linked rings. When one turns, the other turns the opposite way.',
  t_lock: 'A locked ring will not turn. Set the others to match it.',
  t_group: 'Rings joined by a bridge all turn together.',
  t_chain: 'Bridges are chained: turning one ring can undo another you already set. Plan your order.',
  rule: 'Rule', r_once: 'One turn per ring', r_lockon: 'A settled ring locks', rights: 'Turns left',
  t_once: 'You can turn each ring only once. Plan first, then turn; undo is there.',
  t_lockon: 'A ring that settles locks. A locked ring also stops the rings bridged to it.',
  usedRing: 'You already turned this ring', pinnedRing: 'A bridged ring is locked, this one cannot turn',
  stuck: 'You are stuck! Undo or restart.',
  goal: 'Goal', peek: 'Peek', listen: 'Listen',
  m_path: 'Open a corridor for the ball from the hub to the rim', m_neighbor: 'No equal colours side by side across rings (red dots are clashes)',
  m_ray: 'Make every spoke one colour', m_mirror: 'Make every ring left-right symmetric',
  m_memory: 'Memorise the target, then build it. It only flashes', m_sound: 'Listen to the melody; match the notes of the colours at the line',
  chapters: ['Kilim', 'Tile', 'Marbling', 'Mosaic', 'Workshop (test)', 'Modes (test)'],
  h_ring: 'ring', h_cw: 'steps clockwise', h_ccw: 'steps counter-clockwise',
  ringNames: ['Outer', '2nd', '3rd', '4th', 'Inner'], locked: 'This ring is locked', resetAsk: 'Erase progress? Tap again.',
  back: 'Back', loading: 'Preparing…', targetZoom: 'Enlarge target pattern', tapToClose: 'Tap to close',
};

export const STRINGS = { tr, en };
export type Strings = typeof tr;
export type StringKey = Exclude<keyof Strings, 'ringNames' | 'chapters'>;
