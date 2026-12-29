const supabase = require('../config/supabase');

async function requireAuth(req, res, next) {
  const token = req.cookies.sb_token;
  if (!token) return res.redirect('/login');

  const { data: userData, error } = await supabase.auth.getUser(token);
  if (error || !userData?.user) return res.redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userData.user.id)
    .maybeSingle();

  const isAdminEmail = userData.user.email === 'admin@rmutsb.local';

  req.user = userData.user;
  req.profile = profile || {
    id: userData.user.id,
    full_name: userData.user.email,
    role: isAdminEmail ? 'admin' : 'lecturer'
  };

  if (isAdminEmail && req.profile.role !== 'admin') {
    req.profile.role = 'admin';
  }

  res.locals.user = req.user;
  res.locals.profile = req.profile;
  next();
}

function requireRole(role) {
  return (req, res, next) => {
    if (req.profile?.role !== role) {
      return res.status(403).send('ไม่มีสิทธิ์เข้าถึงหน้านี้');
    }
    next();
  };
}

module.exports = { requireAuth, requireRole };