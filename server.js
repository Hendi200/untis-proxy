import express from 'express';
import cors from 'cors';
import { WebUntis } from 'webuntis';

const app = express();
app.use(cors());
app.use(express.json());

// ============================================================
// POST /api/timetable
// Body: { school, server, username, password, weekStart? }
//
// Returns the full weekly timetable formatted for the Stundenplan app.
// ============================================================
app.post('/api/timetable', async (req, res) => {
    const { school, server, username, password, weekStart } = req.body;

    if (!school || !server || !username || !password) {
        return res.status(400).json({ error: 'Felder school, server, username, password sind erforderlich.' });
    }

    let untis;
    try {
        untis = new WebUntis(school, username, password, server);
        await untis.login();
    } catch (e) {
        return res.status(401).json({ error: 'Login fehlgeschlagen: ' + (e.message || 'Unbekannter Fehler') });
    }

    try {
        // Determine the Monday of the requested week (or current week)
        let monday;
        if (weekStart) {
            monday = new Date(weekStart);
        } else {
            const now = new Date();
            const day = now.getDay();
            monday = new Date(now);
            monday.setDate(now.getDate() - (day === 0 ? 6 : day - 1));
        }
        monday.setHours(0, 0, 0, 0);

        const friday = new Date(monday);
        friday.setDate(monday.getDate() + 4);

        // Fetch timetable for the whole week
        const timetable = await untis.getOwnTimetableForRange(monday, friday);

        // Fetch substitutions for the week (room changes, cancellations, etc.)
        let substitutions = [];
        try {
            // getSubstitutions expects Date objects
            substitutions = await untis.getSubstitutions(monday, friday);
        } catch (e) {
            // Some schools don't allow substitution access — that's ok
            console.log('Substitutions not available:', e.message);
        }

        await untis.logout();

        // ---- Format the timetable for our app ----
        // WebUntis lesson format:
        //   { id, date: 20260210, startTime: 755, endTime: 840,
        //     su: [{id, name, longname}], te: [{id, name, longname}],
        //     ro: [{id, name, longname}], kl: [{id, name, longname}],
        //     code?: "cancelled"|"irregular", substText?, ... }

        const DAY_MAP = { 1: 'mo', 2: 'di', 3: 'mi', 4: 'do', 5: 'fr' };

        // Map startTime -> period number
        const PERIOD_MAP = {
            755: 1, 840: 2, 945: 3, 1030: 4,
            1135: 5, 1220: 6, 1315: 7, 1405: 8, 1450: 9, 1540: 10
        };

        const slots = {};       // { "mo-1": { s: "E", t: "SGEU", r: "O 1-01" } }
        const cancelled = {};   // { "mo-1": true }
        const changes = {};     // { "mo-1": { type: "room_change"|"substitution", ... } }

        for (const lesson of timetable) {
            const dateStr = String(lesson.date);
            const y = parseInt(dateStr.slice(0, 4));
            const m = parseInt(dateStr.slice(4, 6)) - 1;
            const d = parseInt(dateStr.slice(6, 8));
            const dateObj = new Date(y, m, d);
            const weekday = dateObj.getDay(); // 1=Mo, ..., 5=Fr
            const dayKey = DAY_MAP[weekday];
            if (!dayKey) continue;

            // Find period number from start time
            const period = PERIOD_MAP[lesson.startTime];
            if (!period) continue;

            const slotId = `${dayKey}-${period}`;

            const subject = lesson.su && lesson.su[0] ? lesson.su[0].name : '';
            const teacher = lesson.te && lesson.te[0] ? lesson.te[0].name : '';
            const room = lesson.ro && lesson.ro[0] ? lesson.ro[0].name : '';

            if (lesson.code === 'cancelled') {
                cancelled[slotId] = true;
                // Still store the original lesson info
                slots[slotId] = {
                    s: subject.toUpperCase(),
                    t: teacher.toUpperCase(),
                    r: room.toUpperCase()
                };
            } else {
                slots[slotId] = {
                    s: subject.toUpperCase(),
                    t: teacher.toUpperCase(),
                    r: room.toUpperCase()
                };

                if (lesson.code === 'irregular') {
                    changes[slotId] = { type: 'substitution', text: lesson.substText || '' };
                }
            }
        }

        // Process substitutions for room changes
        for (const sub of substitutions) {
            const dateStr = String(sub.date);
            const y = parseInt(dateStr.slice(0, 4));
            const m = parseInt(dateStr.slice(4, 6)) - 1;
            const d = parseInt(dateStr.slice(6, 8));
            const dateObj = new Date(y, m, d);
            const weekday = dateObj.getDay();
            const dayKey = DAY_MAP[weekday];
            if (!dayKey) continue;

            const period = PERIOD_MAP[sub.startTime];
            if (!period) continue;
            const slotId = `${dayKey}-${period}`;

            if (sub.type === 'cancel') {
                cancelled[slotId] = true;
            } else if (sub.reschedule && sub.reschedule.isOriginal === false) {
                // Room change
                const newRoom = sub.ro && sub.ro[0] ? sub.ro[0].name : '';
                if (newRoom && slots[slotId]) {
                    changes[slotId] = {
                        type: 'room_change',
                        oldRoom: slots[slotId].r,
                        newRoom: newRoom.toUpperCase()
                    };
                    slots[slotId].r = newRoom.toUpperCase();
                }
            }
        }

        // Calculate ISO week number for the response
        const getISOWeek = (date) => {
            const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
            d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
            const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
            return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
        };

        res.json({
            week: getISOWeek(monday),
            year: monday.getFullYear(),
            monday: monday.toISOString().slice(0, 10),
            slots,
            cancelled,
            changes,
            lessonCount: timetable.length
        });

    } catch (e) {
        try { await untis.logout(); } catch (_) {}
        res.status(500).json({ error: 'Fehler beim Laden: ' + (e.message || 'Unbekannt') });
    }
});

// ============================================================
// POST /api/validate
// Quick login check — just tests if credentials work
// ============================================================
app.post('/api/validate', async (req, res) => {
    const { school, server, username, password } = req.body;
    if (!school || !server || !username || !password) {
        return res.status(400).json({ error: 'Alle Felder erforderlich.' });
    }
    try {
        const untis = new WebUntis(school, username, password, server);
        await untis.login();
        await untis.logout();
        res.json({ ok: true });
    } catch (e) {
        res.status(401).json({ ok: false, error: e.message });
    }
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
    console.log(`Untis Proxy läuft auf http://localhost:${PORT}`);
    console.log('Endpoints:');
    console.log('  POST /api/timetable  — Stundenplan laden');
    console.log('  POST /api/validate   — Login testen');
});
