const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');
const { requireAuth } = require('../middleware/auth');

router.use(requireAuth);

router.get('/timetable', async (req, res) => {
  const { data: sections, error } = await supabase
    .from('sections')
    .select('*, courses(code,name_en,name_th), rooms(room_code), semesters(name)')
    .eq('lecturer_id', req.user.id)
    .order('day_of_week')
    .order('start_time');

  if (error) return res.status(400).send(error.message);
  res.render('lecturer/timetable', { sections: sections || [] });
});

router.get('/requests', async (req, res) => {
  const { data: requests } = await supabase
    .from('makeup_requests')
    .select('*, semesters(name), makeup_request_items(*)')
    .eq('requester_id', req.user.id)
    .order('created_at', { ascending: false });

  res.render('lecturer/requests', { requests: requests || [] });
});

router.get('/requests/new', async (req, res) => {
  const sectionId = req.query.section_id || '';

  const [semestersRes, sectionRes] = await Promise.all([
    supabase.from('semesters').select('*').order('id', { ascending: false }),
    sectionId
      ? supabase
          .from('sections')
          .select('*, courses(code,name_en,name_th), rooms(room_code)')
          .eq('id', sectionId)
          .maybeSingle()
      : Promise.resolve({ data: null })
  ]);

  res.render('lecturer/request-form', {
    semesters: semestersRes.data || [],
    prefill: sectionRes.data || null
  });
});

router.post('/requests', async (req, res) => {
  const b = req.body;
  let semesterId = (b.semester_input || b.semester_id || '').trim();

  if (semesterId && !/^[0-9a-f-]{36}$/i.test(semesterId)) {
    const normalizedName = /^\d+$/.test(semesterId)
      ? `${semesterId}/${new Date().getFullYear() + 543}`
      : semesterId;

    const { data: found } = await supabase
      .from('semesters')
      .select('id')
      .eq('name', normalizedName)
      .maybeSingle();

    if (found) {
      semesterId = found.id;
    } else {
      const yearMatch = normalizedName.match(/(\d{4})/);
      const academicYear = yearMatch ? Number(yearMatch[1]) : new Date().getFullYear() + 543;
      const { data: createdSem, error: semErr } = await supabase
        .from('semesters')
        .insert([{ name: normalizedName, academic_year: academicYear, is_active: true }])
        .select('id')
        .single();

      if (semErr) return res.status(400).send(semErr.message);
      semesterId = createdSem.id;
    }
  }

  const { data: createdReq, error: reqErr } = await supabase
  .from('makeup_requests')
  .insert([{
    requester_id: req.user.id,
    semester_id: semesterId || null,
    request_date: b.request_date || new Date().toISOString().slice(0, 10),
    level: b.level,
    request_type: b.request_type,
    official_topic: b.official_topic || null,
    official_location: b.official_location || null,
    official_days: b.official_days ? Number(b.official_days) : null,
    status: 'submitted'
  }])
  .select('id')
  .single();

  if (reqErr) return res.status(400).send(reqErr.message);

  const { error: itemErr } = await supabase
    .from('makeup_request_items')
    .insert([{
      request_id: createdReq.id,
      sec_code_snapshot: b.sec_code,
      room_code_snapshot: b.room_code,
      time_range_snapshot: b.time_range,
      hours_snapshot: Number(b.hours || 4),
      course_name_snapshot: b.course_name,
      replacement_lecturer_name: b.replacement_lecturer_name || null,
      exchange_date: b.exchange_date || null,
      exchange_time_range: b.exchange_time_range || null,
      exchange_hours: b.exchange_hours ? Number(b.exchange_hours) : null,
      exchange_room_code: b.exchange_room_code || null
    }]);

  if (itemErr) return res.status(400).send(itemErr.message);

  res.redirect(`/lecturer/requests/${createdReq.id}/print`);
});

router.get('/requests/:id/print', async (req, res) => {
  const { data: request, error } = await supabase
    .from('makeup_requests')
    .select('*, profiles(prefix,full_name), semesters(name), makeup_request_items(*)')
    .eq('id', req.params.id)
    .single();

  if (error || !request) return res.status(404).send('ไม่พบเอกสาร');
  if (request.requester_id !== req.user.id && req.profile?.role !== 'admin') {
    return res.status(403).send('Forbidden');
  }

  res.render('lecturer/print', { request });
});

module.exports = router;