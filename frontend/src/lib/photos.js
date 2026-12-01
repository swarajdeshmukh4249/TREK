// Photos are loaded directly from Wikimedia Commons (free licences, credited
// on the /credits page). Special:FilePath redirects to a resized copy.
const fp = (file, width = 1600) =>
  `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=${width}`

export const PHOTOS = {
  heroNight:       { src: fp('The Wandering Night (Unsplash).jpg', 2400), file: 'The Wandering Night (Unsplash).jpg', author: 'Sayan Nath', license: 'CC0', caption: 'Night over the Kedarkantha trail' },
  kalsubai:        { src: fp('Sunrise from Kalsubai peak 1.jpg'), file: 'Sunrise from Kalsubai peak 1.jpg', author: 'Ragz13', license: 'CC BY-SA 4.0', caption: 'Sunrise from Kalsubai peak' },
  kalsubaiView:    { src: fp('View from Kalsubai peak.jpg', 2400), file: 'View from Kalsubai peak.jpg', author: 'Ragz13', license: 'CC BY-SA 4.0', caption: 'View from Kalsubai peak' },
  kedarkantha:     { src: fp('Kedarkantha trek.jpg', 2400), file: 'Kedarkantha trek.jpg', author: 'Trekyaarinews', license: 'CC BY-SA 4.0', caption: 'On the Kedarkantha trek' },
  kedarkanthaPeak: { src: fp('Kedarkantha Peak.jpg'), file: 'Kedarkantha Peak.jpg', author: 'Kanthi Kiran', license: 'CC BY-SA 4.0', caption: 'Kedarkantha peak' },
  kedarkanthaCamp: { src: fp('Base camp kedarkantha.jpg', 800), file: 'Base camp kedarkantha.jpg', author: 'Rakesh Kumar', license: 'CC BY-SA 4.0', caption: 'Kedarkantha base camp' },
  judaKaTalab:     { src: fp('Judo lake.jpg', 800), file: 'Judo lake.jpg', author: 'Rakesh Kumar', license: 'CC BY-SA 4.0', caption: 'Juda Ka Talab' },
  triund:          { src: fp('Triund Hill.jpg', 2400), file: 'Triund Hill.jpg', author: 'Alok Kumar', license: 'CC BY-SA 4.0', caption: 'Triund hill' },
  triundCamp:      { src: fp('Triund hill campsite.jpg', 800), file: 'Triund hill campsite.jpg', author: 'Alok Kumar', license: 'CC BY-SA 4.0', caption: 'Triund campsite' },
  hampta:          { src: fp('Chandra Taal (Lake), HP, India, D35 7255nx-01.jpg', 2400), file: 'Chandra Taal (Lake), HP, India, D35 7255nx-01.jpg', author: 'Adarsh Patel', license: 'CC BY-SA 4.0', caption: 'Chandra Taal, Lahaul (Hampta Pass extension)' },
  harishchandragad:{ src: fp('Harishchandragad view from caves.jpg'), file: 'Harishchandragad view from caves.jpg', author: 'Tokendra', license: 'CC BY-SA 4.0', caption: 'Harishchandragad from the caves' },
  rajmachi:        { src: fp('Rajmachi top view.jpg'), file: 'Rajmachi top view.jpg', author: 'BHARATHGOTTEMUKKULA', license: 'CC BY-SA 4.0', caption: 'Rajmachi from the top' },
  torna:           { src: fp('A view of fort torna in monsoon.jpg'), file: 'A view of fort torna in monsoon.jpg', author: 'Pushpak14795', license: 'CC BY-SA 4.0', caption: 'Torna fort in the monsoon' },
  snowPeaks:       { src: fp('The White Mountains Are Calling (165343547).jpeg', 2048), file: 'The White Mountains Are Calling (165343547).jpeg', author: 'Stockified', license: 'CC0', caption: 'Snow peaks' },
}

export const TREK_PHOTO = {
  kalsubai: PHOTOS.kalsubaiView, harishchandragad: PHOTOS.harishchandragad, rajmachi: PHOTOS.rajmachi,
  torna: PHOTOS.torna, kedarkantha: PHOTOS.kedarkantha, triund: PHOTOS.triund, 'hampta-pass': PHOTOS.hampta,
}

export const commonsPage = (file) => `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replace(/ /g, '_'))}`
