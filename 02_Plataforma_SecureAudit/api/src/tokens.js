'use strict';
const jwt = require('jsonwebtoken');

// Se fija el algoritmo (HS256) al firmar y al verificar: así un token con alg "none"
// o firmado con otro algoritmo se rechaza. También se exigen emisor y audiencia.
function signToken(user, jwtCfg) {
  return jwt.sign(
    { role: user.role, tv: user.token_version },
    jwtCfg.secret,
    {
      algorithm: 'HS256',
      subject: String(user.id),
      expiresIn: jwtCfg.expiresIn,
      issuer: jwtCfg.issuer,
      audience: jwtCfg.audience,
    }
  );
}

function verifyToken(token, jwtCfg) {
  return jwt.verify(token, jwtCfg.secret, {
    algorithms: ['HS256'],
    issuer: jwtCfg.issuer,
    audience: jwtCfg.audience,
  });
}

module.exports = { signToken, verifyToken };
