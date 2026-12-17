// Japanese / English. t('key', {vars}); elements with data-i18n="key" are filled by applyI18n().
const dict = {
  ja: {
    brand: 'Run With Shintaro',
    tagline: '走って、見て、残す。日本の毎日をめぐるランニング日記。',
    'nav.home': 'ホーム', 'nav.record': '記録', 'nav.courses': 'コース', 'nav.compare': '比較', 'nav.settings': '設定',
    'common.save': '保存', 'common.cancel': 'キャンセル', 'common.delete': '削除', 'common.close': '閉じる', 'common.edit': '編集',
    'common.back': '戻る', 'common.km': 'km', 'common.ok': 'OK', 'common.loading': '読み込み中…', 'common.done': '完了',
    'stat.distance': '距離', 'stat.time': 'タイム', 'stat.pace': '平均ペース', 'stat.elapsed': '経過', 'stat.runs': 'ラン', 'stat.photos': '写真',
    'stat.currentPace': '現在ペース', 'stat.best': 'ベスト',
    'home.hello': 'きょうは、どこを走る？', 'home.month': '今月', 'home.total': 'これまで',
    'home.recent': '最近のラン', 'home.empty': 'まだランがありません。最初の一歩を記録しましょう。',
    'home.start': '走りに行く', 'home.importGpx': 'GPXを取り込む', 'home.sample': 'サンプルのランを見てみる',
    'home.draft': '記録途中のランがあります。', 'home.resumeDraft': '続きから記録',
    'record.title': 'ランを記録', 'record.start': 'スタート', 'record.pause': '一時停止', 'record.resume': '再開', 'record.finish': '終了',
    'record.gpsWaiting': 'GPSを探しています…', 'record.gpsAcc': 'GPS精度 ±{m}m', 'record.gpsDenied': '位置情報が許可されていません。ブラウザの設定で許可してください。',
    'record.gpsUnavailable': 'この端末では位置情報が使えません。',
    'record.course': 'コース', 'record.noCourse': 'コースなし', 'record.keepOn': '走行中は画面を点けたままにします。画面を消すとGPSが止まる場合があります。',
    'record.confirmFinish': 'ランを終了して保存しますか？', 'record.tooShort': '記録された地点が少ないため保存できませんでした。',
    'record.paused': '一時停止中',
    'run.untitled': '無題のラン', 'run.titlePh': 'タイトル（例：朝の隅田川）', 'run.commentPh': 'ひとこと日記', 'run.replay': 'ラン動画を見る',
    'run.share': '公開・共有', 'run.photos': '写真', 'run.addPhotos': '写真を追加', 'run.noPhotos': '写真はまだありません。走りながら撮った写真を追加すると、追体験で表示されます。',
    'run.exportGpx': 'GPXを書き出す', 'run.saveAsCourse': 'コースとして保存', 'run.delete': 'このランを削除', 'run.confirmDelete': 'このランと写真を削除しますか？元に戻せません。',
    'run.placed.gps': '位置情報', 'run.placed.time': '撮影時刻', 'run.placed.manual': '手動', 'run.placed.none': '未配置',
    'run.place': '地図で位置を指定', 'run.placeHint': '地図をタップすると、写真をその地点（経路上）に置きます。', 'run.commentPhoto': 'この写真のコメント',
    'run.public': '公開', 'run.importing': '写真を読み込み中… {i}/{n}', 'run.imported': '{n}枚を追加しました（自動配置 {a}枚）',
    'run.relink': '自動で配置し直す', 'run.inZone': 'プライバシーゾーン内', 'run.course': 'コース', 'run.splits': 'ラップ（1kmごと）',
    'run.importFailed': '読み込めない写真がありました', 'run.saved': '保存しました',
    'review.title': '公開前の確認', 'review.lead': '下の地図と写真が、そのまま公開されます。赤い円の中の経路は削除されます。',
    'review.route': '公開される経路', 'review.removed': '{n}地点を非公開にしました', 'review.noZones': 'プライバシーゾーンが未設定です。自宅の位置を設定することをおすすめします。',
    'review.setZones': 'ゾーンを設定', 'review.photos': '公開する写真', 'review.showDate': '日付を公開する', 'review.exif': '写真の位置情報など（EXIF）は削除して公開します。',
    'review.preview': '共有ページをプレビュー', 'review.publishGh': 'GitHubに公開', 'review.zip': 'ZIPでダウンロード', 'review.publishing': '公開中… {i}/{n}',
    'review.published': '公開しました。数分後にURLで見られるようになります。', 'review.url': '共有URL', 'review.copy': 'コピー', 'review.copied': 'コピーしました',
    'review.ghMissing': 'GitHubの公開先が未設定です。設定画面で入力するか、ZIPをダウンロードしてください。',
    'review.excluded.zone': 'ゾーン内のため非公開', 'review.excluded.unplaced': '位置が未指定のため非公開',
    'review.history': '公開済み', 'review.unpublish': '公開を取り消す', 'review.confirmUnpublish': 'この共有ページを削除しますか？',
    'review.video': '動画を書き出す（実験的）', 'review.videoRec': '動画を作成中… {p}%', 'review.videoTiles': '地図を準備中…',
    'review.landscape': '横長 16:9', 'review.portrait': '縦長 9:16',
    'courses.title': 'コース', 'courses.new': '新しいコースを作る', 'courses.empty': 'コースはまだありません。地図をタップして作れます。',
    'courses.namePh': 'コース名（例：皇居一周）', 'courses.hint': '地図をタップして点を追加。点はドラッグで移動、タップで削除できます。',
    'courses.undo': '1つ戻す', 'courses.clear': 'すべて消す', 'courses.loop': 'スタートに戻る', 'courses.runIt': 'このコースを走る',
    'courses.runs': 'このコースのラン', 'courses.confirmDelete': 'このコースを削除しますか？', 'courses.needPoints': '2点以上を置いてください',
    'compare.title': '比較', 'compare.trend': 'ペースの推移', 'compare.distanceTrend': '距離の推移', 'compare.all': 'すべてのラン', 'compare.byCourse': 'コースで絞り込む',
    'compare.pick': '2つ選ぶと差を表示します', 'compare.diff': '比較', 'compare.faster': '速い', 'compare.slower': '遅い', 'compare.empty': '比較するにはランが2つ以上必要です。',
    'compare.date': '日付', 'compare.pb': '自己ベスト',
    'settings.title': '設定', 'settings.lang': '言語', 'settings.map': '地図のスタイル', 'settings.author': '表示名',
    'settings.zones': 'プライバシーゾーン', 'settings.zonesLead': '自宅や職場の周りを登録すると、その範囲の経路と写真は公開されません。',
    'settings.addZone': 'ゾーンを追加', 'settings.zoneName': '名前', 'settings.radius': '半径', 'settings.zoneHint': '地図をタップして中心を決め、半径を選んで保存します。',
    'settings.useHere': '現在地を中心にする', 'settings.photoTz': '写真の時刻のずれ（分）', 'settings.photoTzHint': 'カメラの時計がずれているときに調整します。',
    'settings.showDate': '日付を公開する（既定）',
    'settings.publish': '公開先（GitHub）', 'settings.publishLead': '共有ページのデータをGitHubのリポジトリにコミットします。トークンはこの端末にだけ保存されます。',
    'settings.owner': 'オーナー', 'settings.repo': 'リポジトリ', 'settings.branch': 'ブランチ', 'settings.dir': '保存フォルダ', 'settings.token': 'アクセストークン',
    'settings.siteBase': '公開サイトのURL', 'settings.siteBaseHint': '例：https://example.github.io/run/ （このアプリを置いたURL）', 'settings.test': '接続テスト',
    'settings.testOk': '接続できました', 'settings.data': 'データ', 'settings.backup': 'バックアップを書き出す', 'settings.restore': 'バックアップから復元',
    'settings.restored': '復元しました', 'settings.install': 'ホーム画面に追加', 'settings.installHint': 'ブラウザのメニューから「ホーム画面に追加」または「アプリをインストール」を選んでください。',
    'settings.about': 'このアプリについて', 'settings.storage': '保存容量 {used} / {quota}',
    'gpx.imported': 'GPXを取り込みました', 'gpx.failed': 'GPXを読み込めませんでした', 'gpx.noTime': 'このGPXには時刻がないため、時刻は推定（6分/km）です。',
    'share.play': '再生', 'share.pause': '一時停止', 'share.speed': '速度', 'share.diary': '写真の日記', 'share.by': '{name} のラン',
    'share.notFound': 'この共有ページは見つかりませんでした。', 'share.preview': 'プレビュー（まだ公開されていません）', 'share.thanks': '一緒に走ってくれてありがとう',
    'share.photo': '写真', 'share.fullscreen': '全画面', 'share.tapToStart': 'タップして追体験をはじめる', 'share.madeWith': 'Run With Shintaro で記録',
    'share.restart': 'もう一度',
    'share.mode': '表示', 'share.modeGame': 'ゲーム動画', 'share.modeMap': '地図で追体験', 'share.saveVideo': '動画を保存',
    'share.recording': '録画中… {p}%', 'share.videoFailed': 'このブラウザでは動画を保存できませんでした（Chrome / Edge をお試しください）',
  },
  en: {
    brand: 'Run With Shintaro',
    tagline: 'Run, look, remember. A running diary through everyday Japan.',
    'nav.home': 'Home', 'nav.record': 'Record', 'nav.courses': 'Courses', 'nav.compare': 'Compare', 'nav.settings': 'Settings',
    'common.save': 'Save', 'common.cancel': 'Cancel', 'common.delete': 'Delete', 'common.close': 'Close', 'common.edit': 'Edit',
    'common.back': 'Back', 'common.km': 'km', 'common.ok': 'OK', 'common.loading': 'Loading…', 'common.done': 'Done',
    'stat.distance': 'Distance', 'stat.time': 'Time', 'stat.pace': 'Avg pace', 'stat.elapsed': 'Elapsed', 'stat.runs': 'Runs', 'stat.photos': 'Photos',
    'stat.currentPace': 'Current pace', 'stat.best': 'Best',
    'home.hello': 'Where shall we run today?', 'home.month': 'This month', 'home.total': 'All time',
    'home.recent': 'Recent runs', 'home.empty': 'No runs yet. Record your first steps.',
    'home.start': 'Go for a run', 'home.importGpx': 'Import GPX', 'home.sample': 'Try a sample run',
    'home.draft': 'A run is still in progress.', 'home.resumeDraft': 'Continue recording',
    'record.title': 'Record a run', 'record.start': 'Start', 'record.pause': 'Pause', 'record.resume': 'Resume', 'record.finish': 'Finish',
    'record.gpsWaiting': 'Looking for GPS…', 'record.gpsAcc': 'GPS ±{m} m', 'record.gpsDenied': 'Location permission is off. Allow it in your browser settings.',
    'record.gpsUnavailable': 'Location is not available on this device.',
    'record.course': 'Course', 'record.noCourse': 'No course', 'record.keepOn': 'The screen stays on while running. GPS may stop if the screen turns off.',
    'record.confirmFinish': 'Finish and save this run?', 'record.tooShort': 'Too few points were recorded to save a run.',
    'record.paused': 'Paused',
    'run.untitled': 'Untitled run', 'run.titlePh': 'Title (e.g. Morning by the Sumida)', 'run.commentPh': 'A line for the diary', 'run.replay': 'Watch the run video',
    'run.share': 'Publish & share', 'run.photos': 'Photos', 'run.addPhotos': 'Add photos', 'run.noPhotos': 'No photos yet. Photos taken on the run appear in the replay.',
    'run.exportGpx': 'Export GPX', 'run.saveAsCourse': 'Save as course', 'run.delete': 'Delete this run', 'run.confirmDelete': 'Delete this run and its photos? This cannot be undone.',
    'run.placed.gps': 'GPS', 'run.placed.time': 'Time', 'run.placed.manual': 'Manual', 'run.placed.none': 'Not placed',
    'run.place': 'Place on map', 'run.placeHint': 'Tap the map to put the photo at that spot on the route.', 'run.commentPhoto': 'Comment for this photo',
    'run.public': 'Public', 'run.importing': 'Importing photos… {i}/{n}', 'run.imported': 'Added {n} photos ({a} placed automatically)',
    'run.relink': 'Re-place automatically', 'run.inZone': 'In a privacy zone', 'run.course': 'Course', 'run.splits': 'Splits (per km)',
    'run.importFailed': 'Some photos could not be read', 'run.saved': 'Saved',
    'review.title': 'Review before publishing', 'review.lead': 'The map and photos below are exactly what will be public. Route inside the red circles is removed.',
    'review.route': 'Route to publish', 'review.removed': '{n} points hidden', 'review.noZones': 'No privacy zone yet. Setting one around your home is recommended.',
    'review.setZones': 'Set zones', 'review.photos': 'Photos to publish', 'review.showDate': 'Show the date', 'review.exif': 'Photo metadata (EXIF, incl. location) is removed before publishing.',
    'review.preview': 'Preview share page', 'review.publishGh': 'Publish to GitHub', 'review.zip': 'Download ZIP', 'review.publishing': 'Publishing… {i}/{n}',
    'review.published': 'Published. The URL will work in a few minutes.', 'review.url': 'Share URL', 'review.copy': 'Copy', 'review.copied': 'Copied',
    'review.ghMissing': 'No GitHub destination set. Fill it in Settings, or download the ZIP.',
    'review.excluded.zone': 'Hidden: inside a zone', 'review.excluded.unplaced': 'Hidden: not placed',
    'review.history': 'Published', 'review.unpublish': 'Unpublish', 'review.confirmUnpublish': 'Delete this share page?',
    'review.video': 'Export video (experimental)', 'review.videoRec': 'Making video… {p}%', 'review.videoTiles': 'Preparing map…',
    'review.landscape': 'Landscape 16:9', 'review.portrait': 'Portrait 9:16',
    'courses.title': 'Courses', 'courses.new': 'Create a course', 'courses.empty': 'No courses yet. Tap the map to draw one.',
    'courses.namePh': 'Course name (e.g. Imperial Palace loop)', 'courses.hint': 'Tap the map to add points. Drag a point to move it; tap it to remove.',
    'courses.undo': 'Undo', 'courses.clear': 'Clear', 'courses.loop': 'Back to start', 'courses.runIt': 'Run this course',
    'courses.runs': 'Runs on this course', 'courses.confirmDelete': 'Delete this course?', 'courses.needPoints': 'Place at least 2 points',
    'compare.title': 'Compare', 'compare.trend': 'Pace over time', 'compare.distanceTrend': 'Distance over time', 'compare.all': 'All runs', 'compare.byCourse': 'Filter by course',
    'compare.pick': 'Pick two runs to see the difference', 'compare.diff': 'Comparison', 'compare.faster': 'faster', 'compare.slower': 'slower', 'compare.empty': 'You need at least two runs to compare.',
    'compare.date': 'Date', 'compare.pb': 'Personal best',
    'settings.title': 'Settings', 'settings.lang': 'Language', 'settings.map': 'Map style', 'settings.author': 'Display name',
    'settings.zones': 'Privacy zones', 'settings.zonesLead': 'Route and photos inside these circles (home, work…) are never published.',
    'settings.addZone': 'Add zone', 'settings.zoneName': 'Name', 'settings.radius': 'Radius', 'settings.zoneHint': 'Tap the map to set the centre, choose a radius, then save.',
    'settings.useHere': 'Use my location', 'settings.photoTz': 'Photo time offset (min)', 'settings.photoTzHint': 'Adjust if your camera clock is off.',
    'settings.showDate': 'Show date on shares (default)',
    'settings.publish': 'Publishing (GitHub)', 'settings.publishLead': 'Share data is committed to a GitHub repository. The token is stored on this device only.',
    'settings.owner': 'Owner', 'settings.repo': 'Repository', 'settings.branch': 'Branch', 'settings.dir': 'Folder', 'settings.token': 'Access token',
    'settings.siteBase': 'Public site URL', 'settings.siteBaseHint': 'e.g. https://example.github.io/run/ (where this app is hosted)', 'settings.test': 'Test connection',
    'settings.testOk': 'Connected', 'settings.data': 'Data', 'settings.backup': 'Export backup', 'settings.restore': 'Restore backup',
    'settings.restored': 'Restored', 'settings.install': 'Add to Home screen', 'settings.installHint': 'Use your browser menu: "Add to Home screen" or "Install app".',
    'settings.about': 'About', 'settings.storage': 'Storage {used} / {quota}',
    'gpx.imported': 'GPX imported', 'gpx.failed': 'Could not read the GPX file', 'gpx.noTime': 'This GPX has no times; times are estimated at 6:00/km.',
    'share.play': 'Play', 'share.pause': 'Pause', 'share.speed': 'Speed', 'share.diary': 'Photo diary', 'share.by': "{name}'s run",
    'share.notFound': 'This share page could not be found.', 'share.preview': 'Preview (not published yet)', 'share.thanks': 'Thanks for running with me',
    'share.photo': 'Photo', 'share.fullscreen': 'Fullscreen', 'share.tapToStart': 'Tap to start the run', 'share.madeWith': 'Recorded with Run With Shintaro',
    'share.restart': 'Again',
    'share.mode': 'View', 'share.modeGame': 'Game video', 'share.modeMap': 'Map replay', 'share.saveVideo': 'Save video',
    'share.recording': 'Recording… {p}%', 'share.videoFailed': 'Could not save the video in this browser (try Chrome or Edge).',
  },
};

let lang = 'ja';

export function setLang(l) {
  lang = dict[l] ? l : 'ja';
  document.documentElement.lang = lang;
}
export const getLang = () => lang;

export function t(key, vars) {
  let s = dict[lang][key] ?? dict.ja[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  return s;
}

export function applyI18n(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-ph]').forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
  root.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); el.setAttribute('aria-label', t(el.dataset.i18nTitle)); });
}

/** 2026-12-17 → 2026年12月17日（木） / Thu, 17 Dec 2026 */
export function formatDate(d, { weekday = true, year = true } = {}) {
  const date = typeof d === 'string' ? new Date(d + 'T12:00:00') : new Date(d);
  return date.toLocaleDateString(lang === 'ja' ? 'ja-JP' : 'en-GB', { year: year ? 'numeric' : undefined, month: lang === 'ja' ? 'long' : 'short', day: 'numeric', weekday: weekday ? 'short' : undefined });
}

export function formatTime(d) {
  return new Date(d).toLocaleTimeString(lang === 'ja' ? 'ja-JP' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
}

/** Labels the replay renderer needs. */
export function replayText() {
  return {
    brand: t('brand'), elapsed: t('stat.elapsed'), distance: t('stat.distance'), time: t('stat.time'), pace: t('stat.pace'),
    photos: t('stat.photos'), photo: t('share.photo'), thanks: t('share.thanks'), untitled: t('run.untitled'),
    formatDate: (s) => formatDate(s),
  };
}
