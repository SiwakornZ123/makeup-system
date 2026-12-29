const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');
const { requireAuth, requireRole } = require('../middleware/auth');

router.use(requireAuth, requireRole('admin'));

// หน้าหลัก Admin
router.get('/', async (req, res) => {
  const semesterId = req.query.semester_id || '';
  const statusFilter = req.query.status || '';

  const [semesters, courses, rooms, sections, lecturers] = await Promise.all([
    supabase.from('semesters').select('*').order('academic_year', { ascending: false }),
    supabase.from('courses').select('*').order('code'),
    supabase.from('rooms').select('*').order('room_code'),
    supabase
      .from('sections')
      .select('*, courses(code,name_en), rooms(room_code), profiles(full_name), semesters(name)')
      .order('day_of_week')
      .order('start_time'),
    supabase.from('profiles').select('*').eq('role', 'lecturer').order('full_name')
  ]);

  let reqQuery = supabase
    .from('makeup_requests')
    .select('*, profiles(full_name), semesters(name), makeup_request_items(*)')
    .order('created_at', { ascending: false });

  if (semesterId) reqQuery = reqQuery.eq('semester_id', semesterId);
  if (statusFilter) reqQuery = reqQuery.eq('status', statusFilter);

  const { data: requests } = await reqQuery;

  res.render('admin/dashboard', {
    semesters: semesters.data || [],
    courses: courses.data || [],
    rooms: rooms.data || [],
    sections: sections.data || [],
    lecturers: lecturers.data || [],
    requests: requests || [],
    selectedSemester: semesterId,
    selectedStatus: statusFilter
  });
});

// --- ภาคการศึกษา ---
router.post('/semesters', async (req, res) => {
  await supabase.from('semesters').insert([{
    name: req.body.name,
    academic_year: Number(req.body.academic_year),
    is_active: req.body.is_active === 'on'
  }]);
  res.redirect('/admin');
});

router.post('/semesters/:id/delete', async (req, res) => {
  await supabase.from('semesters').delete().eq('id', req.params.id);
  res.redirect('/admin');
});

// --- รายวิชา ---
router.post('/courses', async (req, res) => {
  await supabase.from('courses').insert([{
    code: req.body.code,
    name_th: req.body.name_th || '',
    name_en: req.body.name_en,
    default_hours: Number(req.body.default_hours || 4)
  }]);
  res.redirect('/admin');
});

router.post('/courses/:id/update', async (req, res) => {
  await supabase.from('courses').update({
    code: req.body.code,
    name_th: req.body.name_th || '',
    name_en: req.body.name_en,
    default_hours: Number(req.body.default_hours || 4)
  }).eq('id', req.params.id);
  res.redirect('/admin');
});

router.post('/courses/:id/delete', async (req, res) => {
  await supabase.from('courses').delete().eq('id', req.params.id);
  res.redirect('/admin');
});

// --- ห้องเรียน ---
router.post('/rooms', async (req, res) => {
  await supabase.from('rooms').insert([{
    room_code: req.body.room_code,
    building: req.body.building || '',
    capacity: Number(req.body.capacity || 40)
  }]);
  res.redirect('/admin');
});

router.post('/rooms/:id/update', async (req, res) => {
  await supabase.from('rooms').update({
    room_code: req.body.room_code,
    building: req.body.building || '',
    capacity: Number(req.body.capacity || 40)
  }).eq('id', req.params.id);
  res.redirect('/admin');
});

router.post('/rooms/:id/delete', async (req, res) => {
  await supabase.from('rooms').delete().eq('id', req.params.id);
  res.redirect('/admin');
});

// --- ห้องนักศึกษา (Sec.) ---
router.post('/sections', async (req, res) => {
  await supabase.from('sections').insert([{
    semester_id: req.body.semester_id,
    course_id: req.body.course_id,
    room_id: req.body.room_id || null,
    lecturer_id: req.body.lecturer_id || null,
    sec_code: req.body.sec_code,
    day_of_week: Number(req.body.day_of_week),
    start_time: req.body.start_time,
    end_time: req.body.end_time,
    hours_per_session: Number(req.body.hours_per_session || 4)
  }]);
  res.redirect('/admin');
});

router.post('/sections/:id/delete', async (req, res) => {
  await supabase.from('sections').delete().eq('id', req.params.id);
  res.redirect('/admin');
});

// --- สถานะคำขอสอนชดเชย ---
router.post('/requests/:id/status', async (req, res) => {
  await supabase.from('makeup_requests')
    .update({ status: req.body.status })
    .eq('id', req.params.id);
  res.redirect('/admin');
});

// --- Export รายงาน CSV แยกตามภาคการศึกษา ---
router.get('/report.csv', async (req, res) => {
  const semesterId = req.query.semester_id || '';
  let query = supabase
    .from('makeup_requests')
    .select('*, profiles(full_name), semesters(name), makeup_request_items(*)')
    .order('created_at', { ascending: false });

  if (semesterId) query = query.eq('semester_id', semesterId);
  const { data } = await query;

  const rows = [
    ['ภาคการศึกษา', 'อาจารย์', 'วันที่ยื่น', 'สถานะ', 'Sec.', 'ห้องเดิม', 'เวลาเดิม', 'ชม.', 'วิชา', 'ผู้สอนแทน', 'วันชดเชย', 'เวลาชดเชย', 'ห้องชดเชย']
  ];

  for (const r of data || []) {
    const item = r.makeup_request_items?.[0] || {};
    rows.push([
      r.semesters?.name || '',
      r.profiles?.full_name || '',
      r.request_date || '',
      r.status || '',
      item.sec_code_snapshot || '',
      item.room_code_snapshot || '',
      item.time_range_snapshot || '',
      item.hours_snapshot || '',
      item.course_name_snapshot || '',
      item.replacement_lecturer_name || '',
      item.exchange_date || '',
      item.exchange_time_range || '',
      item.exchange_room_code || ''
    ]);
  }

  const csv = '\uFEFF' + rows.map(col =>
    col.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')
  ).join('\r\n');

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="makeup-report.csv"');
  res.send(csv);
});

module.exports = router;