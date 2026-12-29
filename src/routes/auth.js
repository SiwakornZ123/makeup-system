const express = require('express');
const router = express.Router();
const supabase = require('../config/supabase');

router.get('/login', (req, res) => {
  res.render('login', { error: null });
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.session) {
    return res.render('login', { error: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' });
  }

  res.cookie('sb_token', data.session.access_token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 1000 * 60 * 60 * 24
  });

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', data.user.id)
    .single();

  return res.redirect(profile?.role === 'admin' ? '/admin' : '/lecturer/timetable');
});

router.post('/logout', (req, res) => {
  res.clearCookie('sb_token');
  res.redirect('/login');
});

module.exports = router;