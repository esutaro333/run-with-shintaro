import { db } from '../db.js';
import { h, add, icon, routeSvg } from '../ui.js';
import { t, formatDate } from '../i18n.js';
import { formatKm, formatDuration, runStats } from '../geo.js';

export async function render(el) {
  const courses = (await db.all('courses')).sort((a, b) => b.createdAt - a.createdAt);
  const runs = await db.all('runs');
  add(el, h('div.page-head',
    h('h1', t('courses.title')),
    h('div.row', h('a.btn.primary', { href: '#/course/new' }, icon('plus'), t('courses.new'))),
  ));
  if (!courses.length) { add(el, h('div.card.empty', icon('courses'), h('p', t('courses.empty')))); return; }
  add(el, h('div.stack', courses.map((c) => {
    const onIt = runs.filter((r) => r.courseId === c.id);
    const best = onIt.length ? Math.min(...onIt.map((r) => runStats(r).time)) : null;
    return h('a.card.course-item', { href: `#/course/${c.id}` },
      routeSvg(c.points),
      h('div', { style: { flex: 1 } },
        h('h3', c.name),
        h('div.small.muted', `${formatKm(c.distance)} km · ${onIt.length} ${t('stat.runs')}`, best ? ` · ${t('stat.best')} ${formatDuration(best)}` : ''),
        h('div.small.muted', formatDate(c.createdAt, { weekday: false })),
      ),
    );
  })));
}
