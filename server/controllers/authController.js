const { Op } = require('sequelize');
const { User } = require('../models');
const generateToken = require('../utils/generateToken');
const { validateRegister, validateLogin } = require('../middleware/validators');
const { logActivite } = require('./activiteController');
const crypto = require('crypto');
const {sequelize}=require('../config/database');
const {fail}=require('../utils/transactionSafety');
const {profilePreferences}=require('../utils/backupSchedule');
const emailPattern=value=>String(value??'').replace(/[\\%_]/g,c=>'\\'+c);
const hashMfa=value=>crypto.createHash('sha256').update(String(value)).digest('hex');
const { sendEmail, getVerificationTemplate, getResetPasswordTemplate } = require('../utils/emailService');
const { uploadImage } = require('../utils/cloudinary');
const { authenticator } = require('otplib');
const qrcode = require('qrcode');

// Deprecated local version replaced by utility
const uploadAvatarToCloudinary = (buffer, mime) => uploadImage(buffer, 'avatars', mime);

const setRefreshTokenCookie = (res, refreshToken) => {
  res.cookie('refreshToken', refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'strict',
    maxAge: 7 * 24 * 60 * 60 * 1000 // 7 jours
  });
};

// @desc    Register a new user
const registerAdmin = async (req, res, next) => {
  
  // Patch automatique si nom manquant
  if (!req.body.nom) {
    if (req.body.entrepriseNom) {
      req.body.nom = 'Propriétaire ' + req.body.entrepriseNom;
    } else {
      req.body.nom = 'Admin Lumo'; // Fallback ultime
    }
  }

  const { error } = validateRegister(req.body);
  if (error) {
    console.warn(`[LUMO_VAL_FAIL] ${error.details[0].message}`);
    return res.status(400).json({ 
      message: error.details[0].message,
      field: error.details[0].path[0] 
    });
  }

  const { nom, email, motDePasse, typeActivite, telephone, entrepriseNom, devise, ville, tauxDollar } = req.body;

  try {
    const { Op } = require('sequelize');
    const userExists = await User.findOne({ where: { email: { [Op.iLike]:emailPattern(email) } } });
    if (userExists) return res.status(400).json({ message: 'Cet email est déjà utilisé par un autre compte' });

    // Check if it's the first user ever
    // Platform administrators must be provisioned explicitly outside public registration.
    const isFirstUser = false;

    const verificationCode = crypto.randomInt(100000,1000000).toString();

    
    const hashedVerificationCode = 'v1:'+Date.now()+':'+hashMfa(verificationCode);

    const avatarUrl = req.file ? await uploadAvatarToCloudinary(req.file.buffer, req.file.mimetype) : 'default_avatar.png';

    const user = await sequelize.transaction(async transaction=>{
      const created=await User.create({
      nom,
      email,
      motDePasse,
      telephone: telephone || null,
      typeActivite,
      avatar: avatarUrl,
      verificationCode: hashedVerificationCode,
      isVerified: isFirstUser, // Auto verify first user
      isAdminValidated: isFirstUser, // Auto validate first user
      role: isFirstUser ? 'superadmin' : 'admin',
      preferences: {
        theme: 'light',
        language: 'fr',
        enabledModules: [],
        exchangeRate: parseFloat(tauxDollar) || 2250
      },
      entreprise: {
        nom: entrepriseNom || 'Mon Commerce',
        devise: devise || 'CDF',
        adresse: ville || ''
      }
      },{transaction});
      if(created.role==='admin')await require('../utils/workspaceModules').initialize(created.id,transaction,created.typeActivite);
      return created;
    });

    if (user) {
      if (!isFirstUser) {
        sendEmail({
          email: user.email,
          subject: 'Vérifiez votre compte Lumo',
          html: getVerificationTemplate(verificationCode, user.nom)
        }).catch(mailError => console.error('Email could not be sent', mailError));
      }

      await logActivite(user.id, 'INSCRIPTION', isFirstUser ? 'SuperAdmin enregistré' : 'Nouvel utilisateur enregistré - Attente de validation', 'System', user.id);
      
      const sessionId = crypto.randomBytes(16).toString('hex');
      const tokens = isFirstUser ? generateToken(user.id, sessionId) : null;
      
      if (isFirstUser) {
        user.activeSessions = [{ sessionId, createdAt: new Date() }];
        await user.save();
        setRefreshTokenCookie(res, tokens.refreshToken);
      }
      res.status(201).json({
        id: user.id,
        nom: user.nom,
        email: user.email,
        isVerified: user.isVerified,
        isAdminValidated: user.isAdminValidated,
        role: user.role,
        token: tokens ? tokens.accessToken : null,
        message: isFirstUser ? 'Compte SuperAdmin créé avec succès.' : 'Inscription réussie. Veuillez vérifier votre email et attendre la validation de l\'administrateur.'
      });
    }
  } catch (error) {
    next(error);
  }
};

const loginAdmin = async (req, res, next) => {
  const { error } = validateLogin(req.body);
  if (error) return res.status(400).json({ message: error.details[0].message });

  const { email, motDePasse } = req.body;

  const startTime = Date.now();
  try {
    console.log('[AUTH_PERF] Login start');
    const { Op } = require('sequelize');
    const user = await User.findOne({ where: { email: { [Op.iLike]:emailPattern(email) } } });
    console.log(`[AUTH_PERF] DB FindUser: ${Date.now() - startTime}ms`);

    if (!user) {
      // SECURITY: message générique — ne pas révéler si l'email existe (anti-énumération)
      return res.status(401).json({ message: "Email ou mot de passe incorrect" });
    }

    const passCheckStart = Date.now();
    const isMatch = await user.matchMotDePasse(motDePasse);
    console.log(`[AUTH_PERF] Bcrypt Compare: ${Date.now() - passCheckStart}ms`);

    if (!isMatch) {
      // SECURITY: même message que "email inconnu" — anti-énumération d'utilisateurs
      return res.status(401).json({ message: "Email ou mot de passe incorrect" });
    }

    // Role check logic
    if (user.role !== 'superadmin') {
        if (!user.isVerified) {
          return res.status(401).json({ message: "Veuillez vérifier votre email avant de vous connecter" });
        }
        if (user.isSuspended) {
          return res.status(401).json({ message: "Votre compte a été suspendu par l'administrateur" });
        }
        if (!user.isAdminValidated) {
          return res.status(401).json({ message: "Votre compte est en attente de validation par l'administrateur principal" });
        }
    }

    // ---- 2FA CHECK (TOTP / Google Authenticator) ----
    if (user.twoFactorEnabled) {
      const challenge=crypto.randomBytes(32).toString('hex');
      const emailCode=user.twoFactorSecret?null:crypto.randomInt(100000,1000000).toString();
      await sequelize.transaction(async transaction=>{
       const locked=await User.findByPk(user.id,{transaction,lock:transaction.LOCK.UPDATE});
       if(!locked||locked.motDePasse!==user.motDePasse||locked.isSuspended||!locked.twoFactorEnabled||locked.twoFactorSecret!==user.twoFactorSecret||(locked.role!=='superadmin'&&(!locked.isVerified||!locked.isAdminValidated)))throw fail('Identifiants ou état du compte modifiés, reconnectez-vous',401);
       locked.twoFactorCode='login:'+hashMfa(challenge)+(emailCode?':'+hashMfa(emailCode):'');
       locked.twoFactorExpire=Date.now()+5*60*1000;
       await locked.save({hooks:false,transaction});
      });
      if(emailCode)await sendEmail({email:user.email,subject:'Code de connexion LUMO',html:getVerificationTemplate(emailCode,user.nom)});
      return res.status(200).json({
        challenge,
        requires2FA: true,
        userId: user.id,
        mfaType: user.twoFactorSecret ? 'totp' : 'email',
        message: user.twoFactorSecret ? 'Entrez votre code Google Authenticator.' : 'Code envoyé par email.'
      });
    }
    // ---- END 2FA CHECK ----

    const sessionId = crypto.randomBytes(16).toString('hex');
    const { accessToken, refreshToken } = generateToken(user.id, sessionId);

    await sequelize.transaction(async transaction=>{
      const locked=await User.findByPk(user.id,{transaction,lock:transaction.LOCK.UPDATE});
      if(!locked||locked.motDePasse!==user.motDePasse||locked.isSuspended||locked.twoFactorEnabled||(locked.role!=='superadmin'&&(!locked.isVerified||!locked.isAdminValidated)))throw fail('Identifiants ou état du compte modifiés, reconnectez-vous',401);
      locked.activeSessions=[...(locked.activeSessions||[]),{sessionId,userAgent:req.headers['user-agent'],ip:req.ip,createdAt:new Date()}].slice(-5);
      await locked.save({hooks:false,transaction});
    });
    setRefreshTokenCookie(res,refreshToken);

    // Non-blocking activity log (Fire and Forget for better performance)
    logActivite(user.id, 'CONNEXION', 'Utilisateur s\'est connecté', req.ip, user.parentId || user.id, user.nom);

    res.status(200).json({
      id: user.id,
      nom: user.nom,
      email: user.email,
      role: user.role,
      typeActivite: user.typeActivite,
      avatar: user.avatar,
      preferences: user.preferences,
      entreprise: user.entreprise,
      twoFactorEnabled: user.twoFactorEnabled,
      token: accessToken,
      // SECURITY: refreshToken is NOT returned in the JSON body.
      // It is only set as an httpOnly cookie (see res.cookie above),
      // which is not accessible to JavaScript (XSS-safe).
      permissions: user.permissions,
    });
  } catch (error) {
    next(error);
  }
};

// @desc  Verify 2FA OTP and return tokens
const verify2FA=async(req,res,next)=>{
 const {userId,code,challenge}=req.body;
 if(!userId||!/^\d{6}$/.test(String(code))||typeof challenge!=='string'||!/^\w{64}$/.test(challenge))return res.status(400).json({message:'Tentative de connexion invalide'});
 try{
  const result=await sequelize.transaction(async transaction=>{
   const user=await User.findByPk(userId,{transaction,lock:transaction.LOCK.UPDATE});
   if(!user||!user.twoFactorEnabled||user.isSuspended||(user.role!=='superadmin'&&(!user.isVerified||!user.isAdminValidated)))throw fail('Tentative de connexion invalide',401);
   const parts=String(user.twoFactorCode||'').split(':');
   if(parts[0]!=='login'||parts[1]!==hashMfa(challenge)||Number(user.twoFactorExpire)<=Date.now())throw fail('Tentative expirée, reconnectez-vous',401);
   const valid=user.twoFactorSecret?authenticator.check(String(code),user.twoFactorSecret):parts[2]===hashMfa(code);
   if(!valid)throw fail('Code invalide',400);
   user.twoFactorCode=null;user.twoFactorExpire=null;
   const sessionId=crypto.randomBytes(16).toString('hex'),tokens=generateToken(user.id,sessionId);
   user.activeSessions=[...(user.activeSessions||[]),{sessionId,createdAt:new Date(),userAgent:req.headers['user-agent'],ip:req.ip}].slice(-5);
   await user.save({hooks:false,transaction});return {user,tokens};
  });
  const {user,tokens}=result;setRefreshTokenCookie(res,tokens.refreshToken);
  await logActivite(user.id,'CONNEXION','Connexion 2FA réussie','System',user.parentId||user.id);
  return res.status(200).json({id:user.id,nom:user.nom,email:user.email,role:user.role,typeActivite:user.typeActivite,avatar:user.avatar,preferences:user.preferences,entreprise:user.entreprise,twoFactorEnabled:user.twoFactorEnabled,permissions:user.permissions,token:tokens.accessToken});
 }catch(error){next(error);}
};

// @desc  Refresh access token using a valid refresh token
const refreshAccessToken = async (req, res, next) => {
  const refreshToken = req.cookies?.refreshToken || req.body?.refreshToken;
  if (!refreshToken) return res.status(400).json({ message: 'Refresh token requis' });

  try {
    const jwt = require('jsonwebtoken');
    const config = require('../config');
    const decoded = jwt.verify(refreshToken, config.jwt.secret,{algorithms:['HS256']});

    if (decoded.type !== 'refresh'||decoded.isImpersonating) {
      return res.status(401).json({ message: 'Token invalide' });
    }

    const user = await User.findByPk(decoded.id);
    if (!user) return res.status(401).json({ message: 'Utilisateur non trouvé' });

    if(user.isSuspended|| (user.role!=='superadmin'&&(!user.isVerified||!user.isAdminValidated)))return res.status(403).json({message:'Compte indisponible'});
    if(user.parentId){const owner=await User.findByPk(user.parentId,{attributes:['id','role','parentId','isSuspended','isVerified','isAdminValidated']});if(!owner||owner.parentId||owner.role!=='admin'||owner.isSuspended||!owner.isVerified||!owner.isAdminValidated)return res.status(403).json({message:'Entreprise indisponible'});}
    const sessionId = decoded.sessionId;
    if(!sessionId||!(user.activeSessions||[]).some(s=>s.sessionId===sessionId))return res.status(401).json({message:'Session révoquée',code:'SESSION_REPLACED'});
    const { accessToken, refreshToken: newRefreshToken } = generateToken(user.id, sessionId);

    setRefreshTokenCookie(res, newRefreshToken);

    // Refresh never rewrites activeSessions: concurrent revocations must remain durable.
    // SECURITY: refreshToken is only set as an httpOnly cookie, not returned in JSON body.
    res.status(200).json({ token: accessToken });
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'Session expirée, veuillez vous reconnecter', code: 'REFRESH_EXPIRED' });
    }
    res.status(401).json({ message: 'Token invalide' });
  }
};

// @desc  Setup TOTP (Generate QR Code)
const validCurrentPassword=value=>typeof value==='string'&&value.length>0&&Buffer.byteLength(value,'utf8')<=1024;
const setupTOTP=async(req,res,next)=>{
 try{
  const password=req.body?.currentPassword;
  if(!validCurrentPassword(password))throw fail('Mot de passe actuel requis');
  const result=await sequelize.transaction(async transaction=>{
   const user=await User.findByPk(req.user.id,{transaction,lock:transaction.LOCK.UPDATE});
   if(!user||!(user.activeSessions||[]).some(v=>v.sessionId===req.authSessionId))throw fail('Session invalide',401);
   if(!await user.matchMotDePasse(password))throw fail('Mot de passe actuel incorrect',403);
   if(user.twoFactorEnabled)throw fail('Double authentification déjà activée',409);
   const secret=authenticator.generateSecret();
   user.twoFactorCode='setup:'+req.authSessionId+':'+secret;user.twoFactorExpire=Date.now()+15*60*1000;
   await user.save({hooks:false,transaction});
   return {secret,email:user.email};
  });
  const qrCode=await qrcode.toDataURL(authenticator.keyuri(result.email,'LUMO Pro',result.secret));
  res.set('Cache-Control','private, no-store');
  return res.json({qrCode,secret:result.secret,message:'Scannez le QR Code avec Google Authenticator.'});
 }catch(e){next(e)}
};
const activateTOTP=async(req,res,next)=>{
 try{
  const code=String(req.body?.code??'');if(!/^\d{6}$/.test(code))throw fail('Code invalide');
  await sequelize.transaction(async transaction=>{
   const user=await User.findByPk(req.user.id,{transaction,lock:transaction.LOCK.UPDATE});
   if(!user||!(user.activeSessions||[]).some(v=>v.sessionId===req.authSessionId))throw fail('Session invalide',401);
   if(user.twoFactorEnabled)throw fail('Double authentification déjà activée',409);
   const [kind,sessionId,secret]=String(user.twoFactorCode||'').split(':');
   if(kind!=='setup'||sessionId!==req.authSessionId||!secret||!(Number(user.twoFactorExpire)>Date.now()))throw fail('Configuration expirée ou autre session',400);
   if(!authenticator.check(code,secret))throw fail('Code incorrect',400);
   user.twoFactorSecret=secret;user.twoFactorEnabled=true;user.twoFactorCode=null;user.twoFactorExpire=null;
   user.activeSessions=(user.activeSessions||[]).filter(v=>v.sessionId===req.authSessionId);
   await user.save({hooks:false,transaction});
  });
  await logActivite(req.user.id,'SECURITE','Double authentification TOTP activée','System',req.user.tenantId);
  res.json({message:'Double authentification activée. Autres sessions révoquées.'});
 }catch(e){next(e)}
};
const disable2FA=async(req,res,next)=>{
 try{
  const password=req.body?.motDePasse;
  if(!validCurrentPassword(password))throw fail('Mot de passe requis');
  await sequelize.transaction(async transaction=>{
   const user=await User.findByPk(req.user.id,{transaction,lock:transaction.LOCK.UPDATE});
   if(!user||!(user.activeSessions||[]).some(v=>v.sessionId===req.authSessionId))throw fail('Session invalide',401);
   if(!await user.matchMotDePasse(password))throw fail('Mot de passe incorrect',403);
   if(!user.twoFactorEnabled)throw fail('Double authentification déjà désactivée',409);
   if(user.twoFactorSecret){
    const code=String(req.body?.code??'');
    if(!/^\d{6}$/.test(code)||!authenticator.check(code,user.twoFactorSecret))throw fail('Code authentificateur requis ou incorrect',403);
   }
   user.twoFactorEnabled=false;user.twoFactorSecret=null;user.twoFactorCode=null;user.twoFactorExpire=null;
   user.activeSessions=(user.activeSessions||[]).filter(v=>v.sessionId===req.authSessionId);
   await user.save({hooks:false,transaction});
  });
  await logActivite(req.user.id,'SECURITE','Double authentification désactivée','System',req.user.tenantId);
  res.json({message:'Double authentification désactivée. Autres sessions révoquées.',twoFactorEnabled:false});
 }catch(e){next(e)}
};

// @desc    Vérifier l'email avec le code
const verifyEmail=async(req,res,next)=>{
 const {email,code}=req.body;
 if(typeof email!=='string'||!/^\d{6}$/.test(String(code)))return res.status(400).json({message:'Code de vérification invalide'});
 try{
 const result=await sequelize.transaction(async transaction=>{
  const user=await User.findOne({where:{email:{[Op.iLike]:emailPattern(email)}},transaction,lock:transaction.LOCK.UPDATE});
  const [version,issued,hash]=String(user?.verificationCode||'').split(':');
  if(!user||user.isVerified||user.isSuspended||version!=='v1'||Date.now()-Number(issued)>15*60*1000||!Number.isFinite(Number(issued))||hash!==hashMfa(code))throw fail('Code invalide ou expiré; demandez un nouveau code',400);
  user.isVerified=true;user.isAdminValidated=true;user.verificationCode=null;
  const sessionId=crypto.randomBytes(16).toString('hex'),tokens=generateToken(user.id,sessionId);
  user.activeSessions=[...(user.activeSessions||[]),{sessionId,createdAt:new Date(),ip:req.ip,userAgent:req.headers['user-agent']}].slice(-5);
  await user.save({hooks:false,transaction});return {user,tokens};
 });
 const {user,tokens}=result;setRefreshTokenCookie(res,tokens.refreshToken);return res.json({id:user.id,nom:user.nom,email:user.email,role:user.role,typeActivite:user.typeActivite,avatar:user.avatar,preferences:user.preferences,entreprise:user.entreprise,twoFactorEnabled:user.twoFactorEnabled,permissions:user.permissions,token:tokens.accessToken,message:'Email vérifié avec succès'});
 }catch(e){next(e)}
};

// @desc    Mot de passe oublié (Envoi OTP)
const forgotPassword = async (req, res, next) => {
  const { email } = req.body;
  try {
    const user = await User.findOne({ where: { email: { [Op.iLike]:emailPattern(email) } } });
    if (!user) return res.status(200).json({message:'Si ce compte existe, un code de récupération sera envoyé.'});

    // Générer un code OTP à 6 chiffres
    const resetOTP = crypto.randomInt(100000,1000000).toString();
    
    user.resetPasswordToken = crypto.createHash('sha256').update(resetOTP).digest('hex');
    user.resetPasswordExpire = new Date(Date.now()+15*60*1000);

    await user.save();

    // Fire-and-forget pour éviter le timeout 499
    sendEmail({
      email: user.email,
      subject: 'Code de récupération - Lumo',
      html: getResetPasswordTemplate(resetOTP, user.nom)
    }).catch(async (err) => {
      console.error('[EMAIL] Échec envoi forgot-password:', err.message);
      user.resetPasswordToken = null;
      user.resetPasswordExpire = null;
      await user.save();
    });

    res.status(200).json({ message: 'Code de récupération envoyé par email' });
  } catch (error) {
    next(error);
  }
};

// @desc    Vérifier le code OTP de réinitialisation
const verifyResetCode = async (req, res, next) => {
  const { email, code } = req.body;
  try {
    const resetPasswordToken = crypto.createHash('sha256').update(code).digest('hex');
    
    const user = await User.findOne({
      where: {
        email: { [Op.iLike]:emailPattern(email) },
        resetPasswordToken,
        resetPasswordExpire: { [require('sequelize').Op.gt]: Date.now() }
      }
    });

    if (!user) return res.status(400).json({ message: 'Code invalide ou expiré' });

    res.status(200).json({ message: 'Code vérifié avec succès. Vous pouvez changer votre mot de passe.' });
  } catch (error) {
    next(error);
  }
};

// @desc    Réinitialiser le mot de passe final
const resetPassword=async(req,res,next)=>{
 const {email,code,motDePasse}=req.body;
 if(typeof email!=='string'||!/^\d{6}$/.test(String(code))||typeof motDePasse!=='string'||!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#]).{8,72}$/.test(motDePasse)||Buffer.byteLength(motDePasse)>72)return res.status(400).json({message:'Code ou mot de passe invalide'});
 try{
 const user=await sequelize.transaction(async transaction=>{
  const row=await User.findOne({where:{email:{[Op.iLike]:emailPattern(email)},resetPasswordToken:hashMfa(code),resetPasswordExpire:{[Op.gt]:new Date()}},transaction,lock:transaction.LOCK.UPDATE});
  if(!row||row.isSuspended)throw fail('Session de récupération expirée');
  row.motDePasse=motDePasse;row.resetPasswordToken=null;row.resetPasswordExpire=null;row.activeSessions=[];row.twoFactorCode=null;row.twoFactorExpire=null;await row.save({transaction});return row;
 });
 await logActivite(user.id,'SECURITE','Mot de passe réinitialisé','System',user.parentId||user.id);return res.json({message:'Votre mot de passe a été modifié avec succès'});
 }catch(e){next(e)}
};

// @desc    Mise à jour du profil / paramètres (y compris avatar)
const updateProfile = async (req, res, next) => {
  try {
    const user = await User.findByPk(req.user.id);
    const { nom, telephone, email, entreprise, preferences, typeActivite, avatar, motDePasse, currentPassword } = req.body;

    if (!user) return res.status(404).json({ message: 'Utilisateur non trouvé' });

    // Require re-authentication before any profile mutation that changes credentials.
    let sessionId=null;
    if(motDePasse){
      if(typeof currentPassword!=='string'||!currentPassword||Buffer.byteLength(currentPassword,'utf8')>1024)return res.status(400).json({message:'Mot de passe actuel requis'});
      if(typeof motDePasse!=='string'||Buffer.byteLength(motDePasse,'utf8')>72)return res.status(400).json({message:'Le nouveau mot de passe ne doit pas dépasser 72 octets'});
      if(!await user.matchMotDePasse(currentPassword))return res.status(403).json({message:'Mot de passe actuel incorrect'});
      const decoded=require('jsonwebtoken').verify(req.headers.authorization.split(' ')[1],require('../config').jwt.secret,{algorithms:['HS256']});
      sessionId=decoded.sessionId;
      if(!sessionId)return res.status(401).json({message:'Session invalide'});
    }
    const originalHash=user.motDePasse;

    // Use explicit undefined checks to prevent falsy values (like "") from keeping old data
    if (nom !== undefined && nom !== null && nom.trim() !== '') user.nom = nom.trim();
    if(email!==undefined&&email!==null&&email!==user.email)return res.status(409).json({message:'Le changement d’adresse email nécessite une procédure de vérification. Contactez le support.'});
    if (telephone !== undefined && telephone !== null) user.telephone = telephone;
    if(typeActivite!==undefined&&typeActivite!==user.typeActivite)return res.status(409).json({code:'BUSINESS_TYPE_IMMUTABLE',message:'Le type de commerce choisi à l’inscription ne peut plus être modifié.'});
    if (entreprise !== undefined && entreprise !== null) user.entreprise = entreprise;
    if (entreprise) {
      user.changed('entreprise', true);
    }

    const preferencePatch=profilePreferences(preferences);

    if (req.file) {
      user.avatar = await uploadAvatarToCloudinary(req.file.buffer, req.file.mimetype);
    } else if (avatar) {
      user.avatar = avatar;
    }

    if (motDePasse) {
      const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#]).{8,100}$/;
      if (!passwordRegex.test(motDePasse)) {
        return res.status(400).json({
          message: 'Le mot de passe doit contenir entre 8 et 100 caractères, une majuscule, une minuscule, un chiffre et un caractère spécial (@$!%*?&#).'
        });
      }
    }

    if (preferences?.exchangeRate !== undefined) {
      const rate = Number(preferences.exchangeRate);
      if (!Number.isFinite(rate) || rate <= 0) {
        return res.status(400).json({ message: 'Taux de change invalide. Il doit être supérieur à 0.' });
      }
    }

    const updatedUser=(motDePasse||preferencePatch)?await sequelize.transaction(async transaction=>{
      const locked=await User.findByPk(user.id,{transaction,lock:transaction.LOCK.UPDATE});
      if(!locked||locked.isSuspended||motDePasse&&(locked.motDePasse!==originalHash||!(locked.activeSessions||[]).some(v=>v.sessionId===sessionId)))throw fail('Session ou mot de passe modifié, reconnectez-vous',401);
      for(const field of user.changed()||[])locked.set(field,user.get(field));
      if(preferencePatch)locked.preferences={...locked.preferences,...preferencePatch};
      if(motDePasse){
        locked.motDePasse=motDePasse;
        locked.activeSessions=(locked.activeSessions||[]).filter(v=>v.sessionId===sessionId);
        locked.twoFactorCode=null;locked.twoFactorExpire=null;locked.resetPasswordToken=null;locked.resetPasswordExpire=null;
      }
      return locked.save({transaction});
    }):await user.save();
    
    // Log activity
    await logActivite(
      updatedUser.id, 
      'PARAMETRES', 
      'Mise à jour du profil et des préférences système', 
      'System', 
      updatedUser.parentId || updatedUser.id
    );
    res.json({
      id: updatedUser.id,
      nom: updatedUser.nom,
      email: updatedUser.email,
      telephone: updatedUser.telephone,
      avatar: updatedUser.avatar,
      entreprise: updatedUser.entreprise,
      preferences: updatedUser.preferences,
      typeActivite: updatedUser.typeActivite,
      twoFactorEnabled: updatedUser.twoFactorEnabled,
    });
  } catch (error) {
    next(error);
  }
};



const updateLogo = async (req, res, next) => {
  try {
    const user = await User.findByPk(req.user.id);
    if (!user) return res.status(404).json({ message: 'Utilisateur non trouvé' });

    if (req.file) {
      const logoUrl = await uploadImage(req.file.buffer, 'logos', req.file.mimetype);
      user.entreprise = { ...user.entreprise, logo: logoUrl };
      user.changed('entreprise', true);
      const updatedUser = await user.save();
      
      res.json({
        id: updatedUser.id,
        nom: updatedUser.nom,
        email: updatedUser.email,
        telephone: updatedUser.telephone,
        avatar: updatedUser.avatar,
        entreprise: updatedUser.entreprise,
        preferences: updatedUser.preferences,
        typeActivite: updatedUser.typeActivite,
        twoFactorEnabled: updatedUser.twoFactorEnabled,
      });
    } else {
        res.status(400).json({ message: 'Aucun fichier fourni' });
    }
  } catch (error) {
    next(error);
  }
};

// @desc    Logout (Revoke token)
const logoutAdmin = async (req, res, next) => {
  try {
    let token;
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
        token = req.headers.authorization.split(' ')[1];
    }
    
    if (token) {
        const { blacklistToken } = require('../middleware/authMiddleware');
        await blacklistToken(token);
        const decoded=require('jsonwebtoken').verify(token,require('../config').jwt.secret);
        await sequelize.transaction(async transaction=>{const user=await User.findByPk(req.user.id,{transaction,lock:transaction.LOCK.UPDATE});if(user){user.activeSessions=(user.activeSessions||[]).filter(s=>s.sessionId!==decoded.sessionId);await user.save({hooks:false,transaction});}});
    }
    
    await logActivite(req.user.id, 'DECONNEXION', 'Utilisateur déconnecté (Jeton révoqué)', 'System', req.user.tenantId);
    
    // Nettoyer le cookie refresh token
    res.clearCookie('refreshToken', {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'strict'
    });

    // M6 Fix: Force radical cleanup on browser side
    res.setHeader('Clear-Site-Data', '"cache", "cookies", "storage"');
    
    res.json({ message: 'Déconnexion réussie' });
  } catch (error) {
    next(error);
  }
};

// @desc    Get current user profile
const getProfile = async (req, res, next) => {
  try {
    const user = await User.findByPk(req.user.id);
    if (!user) return res.status(404).json({ message: 'Utilisateur non trouvé' });

    // Prevent browser from caching old user profile across logins
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    const modules=require('../utils/workspaceModules');
    const owner=user.parentId?await User.findByPk(user.parentId,{attributes:['id','typeActivite','preferences']}):user;
    const workspacePlan=user.role==='superadmin'||!owner?null:await modules.profilePlan(owner);
    const legacyBarArchive=user.role==='admin'&&!user.parentId&&user.typeActivite!=='bar'&&await modules.hasBarArchive(user.id);
    res.json({
      user: {
        id: user.id,
        nom: user.nom,
        email: user.email,
        role: user.role,
        avatar: user.avatar,
        telephone: user.telephone,
        typeActivite: owner?.typeActivite??user.typeActivite,
        legacyBarArchive,
        entreprise: user.entreprise,
        preferences: user.preferences,
        twoFactorEnabled: user.twoFactorEnabled,
        permissions: user.permissions,
        workspaceModules: workspacePlan?.enabled ?? null,
      }
    });
  } catch (error) {
    next(error);
  }
};

// Resend Verification Code
const resendCode = async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ message: 'Email requis' });

    const user = await User.findOne({ where: { email: { [Op.iLike]:emailPattern(email) } } });
    if (!user) return res.status(404).json({ message: 'Utilisateur non trouvé' });
    if (user.isVerified) return res.status(400).json({ message: 'Compte déjà vérifié' });

    const verificationCode = crypto.randomInt(100000,1000000).toString();

    
    const hashedVerificationCode = 'v1:'+Date.now()+':'+hashMfa(verificationCode);
    user.verificationCode = hashedVerificationCode;
    // Expiration is encoded in the persisted verificationCode field.
    await user.save();

    const { sendEmail, getVerificationTemplate } = require('../utils/emailService');
    sendEmail({
      email: user.email,
      subject: 'Nouveau code de vérification Lumo',
      html: getVerificationTemplate(verificationCode, user.nom)
    }).catch(mailError => console.error('Email resend failed', mailError));

    res.json({ message: 'Un nouveau code a été envoyé' });
  } catch (error) {
    next(error);
  }
};

module.exports = { 
    register: registerAdmin, 
    login: loginAdmin, 
    getProfile,
    updateProfile, 
    verifyEmail, 
    resendCode,
    forgotPassword, 
    verifyResetCode,
    resetPassword,
    refreshAccessToken,
    setupTOTP,
    activateTOTP,
    disable2FA,
    verify2FA,
    updateLogo,
    logout: logoutAdmin
};
