const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const nodemailer = require("nodemailer");
require("dotenv").config();

const app = express();
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || "nextsure_local_secret_change_me";
const CLIENT_URL = process.env.CLIENT_URL || `http://localhost:${PORT}`;

app.use(cors({ origin: "*", methods: ["GET", "POST", "PUT", "DELETE"], credentials: true }));
app.use(express.json({ limit: "15mb" }));
app.use(express.urlencoded({ extended: true, limit: "15mb" }));
app.use(express.static(path.join(__dirname, "public")));
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

const uploadDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => cb(null, Date.now() + "-" + file.originalname.replace(/\s+/g, "_")),
});
const upload = multer({ storage });

function hashPassword(password){ return crypto.createHash("sha256").update(String(password || "") + JWT_SECRET).digest("hex"); }
function verifyPassword(password, passwordHash){ return hashPassword(password) === passwordHash; }
function isStrongPassword(password){
  return /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/.test(String(password || ""));
}
function randomToken(bytes=32){ return crypto.randomBytes(bytes).toString("hex"); }
function appUrl(path){ return `${CLIENT_URL}${path}`; }
function b64(obj){ return Buffer.from(JSON.stringify(obj)).toString("base64url"); }
function signToken(payload){
  const data = b64({ ...payload, iat: Date.now(), exp: Date.now() + 1000*60*60*24*7 });
  const sig = crypto.createHmac("sha256", JWT_SECRET).update(data).digest("base64url");
  return `${data}.${sig}`;
}
function verifyToken(token){
  if(!token || !token.includes(".")) return null;
  const [data, sig] = token.split(".");
  const expected = crypto.createHmac("sha256", JWT_SECRET).update(data).digest("base64url");
  if(sig !== expected) return null;
  const payload = JSON.parse(Buffer.from(data, "base64url").toString());
  if(payload.exp && Date.now() > payload.exp) return null;
  return payload;
}
function publicUser(user){
  if(!user) return null;
  return { id:String(user._id), name:user.name, email:user.email, phone:user.phone, role:user.role, address:user.address, branchName:user.branchName, agencyName:user.agencyName, companyName:user.companyName, personalName:user.personalName, visitingCard:user.visitingCard, photoURL:user.photoURL, status:user.status, permissionNote:user.permissionNote, emailVerified:user.emailVerified };
}
async function auth(req,res,next){
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const payload = verifyToken(token);
  if(!payload) return res.status(401).json({ success:false, message:"Unauthorized. Please login first." });
  const user = await User.findById(payload.id);
  if(!user || user.status === "disabled") return res.status(401).json({ success:false, message:"Account disabled or not found." });
  req.user = user; next();
}
function canSeeOrder(user, order){
  if(user.role === "main-admin") return true;
  if(user.role === "branch-admin") return String(order.assignedBranchId || "") === String(user._id) || String(order.assignedBranchEmail || "").toLowerCase() === user.email;
  if(user.role === "agency") return String(order.createdById || "") === String(user._id) || String(order.createdByEmail || "").toLowerCase() === user.email || String(order.assignedAgencyId || "") === String(user._id) || String(order.assignedAgencyEmail || "").toLowerCase() === user.email;
  if(user.role === "customer") return String(order.createdById || "") === String(user._id) || String(order.createdByEmail || "").toLowerCase() === user.email;
  return false;
}
function requireRole(...roles){ return (req,res,next)=> roles.includes(req.user.role) ? next() : res.status(403).json({success:false,message:"Permission denied"}); }

const userSchema = new mongoose.Schema({
  name:String, email:{type:String, unique:true, lowercase:true, trim:true}, phone:String, address:String,
  role:{ type:String, enum:["main-admin","branch-admin","agency","customer"], default:"customer" },
  branchName:String, agencyName:String, companyName:String, personalName:String, visitingCard:String,
  photoURL:String, provider:{type:String, default:"email"},
  passwordHash:String, resetCode:String, resetExpires:Date, emailVerified:{type:Boolean, default:false}, verifyToken:String, verifyExpires:Date, status:{type:String, default:"active"},
  permissionNote:String
}, { timestamps:true });
const User = mongoose.model("User", userSchema);

const pendingSignupSchema = new mongoose.Schema({
  name:String,
  email:{type:String, unique:true, lowercase:true, trim:true},
  phone:String,
  passwordHash:String,
  verifyToken:String,
  verifyExpires:Date,
  role:{type:String, default:"customer"}
}, { timestamps:true });
const PendingSignup = mongoose.model("PendingSignup", pendingSignupSchema);

const orderSchema = new mongoose.Schema({
  orderId:{type:String, unique:true, index:true}, customerName:String, contact:String, email:String, dob:String, age:String,
  country:String, occupation:String, travelDate:String, address:String, company:String, plan:String, duration:String,
  multiplier:Number, offer:Number, total:Number, status:{type:String, default:"Pending"}, passportFile:String,
  policyPdf:String, policyNumber:String, mrNumber:String, calc:Object,
  createdById:String, createdByEmail:String, createdByName:String, createdByRole:String,
  assignedBranchId:String, assignedBranchEmail:String, assignedBranchName:String, assignedAt:Date,
  assignedAgencyId:String, assignedAgencyEmail:String, assignedAgencyName:String, assignedAgencyAt:Date
}, { timestamps:true });
const Order = mongoose.model("Order", orderSchema);

const billSchema = new mongoose.Schema({
  billId:{type:String, unique:true, index:true},
  billType:{type:String, default:"combined"},
  orderId:String, orderRef:String, orderIds:[String], orderCount:Number,
  customerName:String, customerAddress:String,
  agencyName:String, agencyAddress:String,
  billedToName:String, billedToAddress:String,
  policyName:String, country:String, duration:String,
  net:Number, vat:Number, total:Number, discountAmount:Number, totalPayable:Number, payableInWords:String,
  summary:Object,
  items:[mongoose.Schema.Types.Mixed],
  createdById:String, createdByEmail:String
}, { timestamps:true });
const Bill = mongoose.model("Bill", billSchema);
const notificationSchema = new mongoose.Schema({
  type:String,
  title:String,
  message:String,
  orderId:String,
  policyNumber:String,
  actorId:String,
  actorName:String,
  actorRole:String,
  actorEmail:String,
  targetRole:{type:String, default:"main-admin"},
  meta:Object
}, { timestamps:true });
const Notification = mongoose.model("Notification", notificationSchema);

async function notifyMainAdmin({type="system", title="Notification", message="", orderId="", policyNumber="", meta={}}, actor=null){
  try{
    await Notification.create({
      type, title, message, orderId, policyNumber,
      actorId: actor?String(actor._id||actor.id||""):"",
      actorName: actor?.name || actor?.email || "System",
      actorRole: actor?.role || "system",
      actorEmail: actor?.email || "",
      targetRole:"main-admin",
      meta
    });
  }catch(err){ console.log("Notification Error:", err.message); }
}

const transporter = nodemailer.createTransport({
  service: process.env.MAIL_SERVICE || "gmail",
  auth: { user: process.env.MAIL_USER || "nextsure.xyz@gmail.com", pass: process.env.MAIL_PASS || "" },
});
async function sendMailSafe(options){
  if(!process.env.MAIL_PASS) return;
  transporter.sendMail(options).catch(err => console.log("Mail Error:", err.message));
}

async function uniqueOrderId(){
  for(let i=0;i<30;i++){
    const id = "NS" + Math.floor(100000 + Math.random()*900000);
    if(!(await Order.exists({ orderId:id }))) return id;
  }
  return "NS" + Date.now().toString().slice(-6);
}
async function uniqueBillId(){
  for(let i=0;i<50;i++){
    const id = "NS" + Math.floor(10000 + Math.random()*90000);
    if(!(await Bill.exists({ billId:id }))) return id;
  }
  return "NS" + Date.now().toString().slice(-5);
}
function n2w(num){
  num = Math.round(Number(num || 0));
  const a=["","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen"];
  const b=["","","Twenty","Thirty","Forty","Fifty","Sixty","Seventy","Eighty","Ninety"];
  const belowThousand=n=>{let s=""; if(n>=100){s+=a[Math.floor(n/100)]+" Hundred "; n%=100;} if(n>=20){s+=b[Math.floor(n/10)]+" "; n%=10;} if(n>0)s+=a[n]+" "; return s.trim();};
  if(num===0) return "Zero Taka Only";
  let s=""; const crore=Math.floor(num/10000000); if(crore){s+=belowThousand(crore)+" Crore "; num%=10000000;}
  const lakh=Math.floor(num/100000); if(lakh){s+=belowThousand(lakh)+" Lakh "; num%=100000;}
  const thousand=Math.floor(num/1000); if(thousand){s+=belowThousand(thousand)+" Thousand "; num%=1000;}
  if(num) s+=belowThousand(num)+" "; return (s.trim()+" Taka Only");
}

async function seedUsers(){
  const adminEmail = String(process.env.DEFAULT_ADMIN_EMAIL || process.env.ADMIN_EMAIL || "nextsure.xyz@gmail.com").toLowerCase().trim();
  const adminPassword = process.env.DEFAULT_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD || "admin123456";
  await User.findOneAndUpdate({ email:adminEmail }, { name:"Main Admin", email:adminEmail, phone:"+8801851008300", role:"main-admin", passwordHash:hashPassword(adminPassword), emailVerified:true, status:"active", address:"Road No. 126, Plot No. 39, Dhaka 1212" }, { upsert:true, new:true });
  const demo = [
    { name:"Prime Branch Admin", email:"branch@nextsure.xyz", phone:"+8801851008300", role:"branch-admin", branchName:"Prime Branch", address:"Dhaka", passwordHash:hashPassword("branch123"), emailVerified:true, status:"active" },
    { name:"Next Agency", email:"agency@nextsure.xyz", phone:"+8801851008300", role:"agency", agencyName:"Next Agency", companyName:"Next Agency", personalName:"Agency Owner", address:"Dhaka", passwordHash:hashPassword("agency123"), emailVerified:true, status:"active" },
    { name:"Customer User", email:"customer@nextsure.xyz", phone:"+8801851008300", role:"customer", address:"Dhaka", passwordHash:hashPassword("customer123"), emailVerified:true, status:"active" }
  ];
  for(const u of demo){ await User.findOneAndUpdate({email:u.email}, {$setOnInsert:u}, {upsert:true}); }
  console.log(`✅ Main Admin ready: ${adminEmail} / ${adminPassword}`);
}

mongoose.connect(process.env.MONGO_URI, { dbName: process.env.DB_NAME || "nextsure" })
.then(async()=>{ console.log("✅ MongoDB Connected"); await seedUsers(); })
.catch(err=>console.error("❌ MongoDB Error:", err.message));

app.get("/api/health", (req,res)=>res.json({success:true, message:"NextSure API running"}));
app.post("/api/auth/login", async(req,res)=>{
  const email = String(req.body.email || "").toLowerCase().trim();
  const password = String(req.body.password || "");
  const user = await User.findOne({ email });
  if(!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) return res.status(401).json({success:false, message:"Invalid email or password"});
  if(user.status === "disabled") return res.status(403).json({success:false, message:"Your account is disabled"});
  if(user.provider !== "google" && user.emailVerified === false) return res.status(403).json({success:false, message:"Please verify your email first. Check your inbox."});
  const token = signToken({ id:String(user._id), role:user.role, email:user.email });
  res.json({success:true, token, user:publicUser(user)});
});
app.post("/api/auth/register", async(req,res)=>{
  const email = String(req.body.email || "").toLowerCase().trim();
  const password = String(req.body.password || "");
  const name = String(req.body.name || "").trim();
  const phone = String(req.body.phone || "").trim();
  const role = "customer";

  if(!name) return res.status(400).json({success:false, message:"Full name required"});
  if(!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({success:false, message:"Valid email required"});
  if(!isStrongPassword(password)) return res.status(400).json({success:false, message:"Strong password required: 8+ chars, uppercase, lowercase, number and special character."});
  if(await User.exists({email})) return res.status(409).json({success:false, message:"This email already has an account"});

  const verifyToken = randomToken(32);
  const verifyUrl = appUrl(`/verify-email.html?token=${encodeURIComponent(verifyToken)}`);
  await PendingSignup.findOneAndUpdate(
    { email },
    { name, email, phone, role, passwordHash:hashPassword(password), verifyToken:hashPassword(verifyToken), verifyExpires:new Date(Date.now()+60*60*1000) },
    { upsert:true, new:true }
  );

  await sendMailSafe({
    from:`"NextSure" <${process.env.MAIL_USER || "nextsure.xyz@gmail.com"}>`,
    to:email,
    subject:"Verify your NextSure account",
    html:`<h2>Verify your NextSure account</h2><p>Hello ${name},</p><p>Click the button below to verify your email and create your customer account.</p><p><a style="background:#4f46e5;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none" href="${verifyUrl}">Verify Email</a></p><p>This link is valid for 1 hour.</p><p>${verifyUrl}</p>`
  });
  console.log(`Email verification link for ${email}: ${verifyUrl}`);
  res.json({success:true, message:"Verification link sent. Please check your email to activate the account.", verifyPage:verifyUrl});
});

app.get("/api/auth/verify-email", async(req,res)=>{
  const token = String(req.query.token || "").trim();
  if(!token) return res.redirect(`/verify-email.html?error=${encodeURIComponent("Verification token missing")}`);
  const pending = await PendingSignup.findOne({ verifyToken:hashPassword(token) });
  if(!pending) return res.redirect(`/verify-email.html?error=${encodeURIComponent("Invalid or already used verification link")}`);
  if(new Date(pending.verifyExpires).getTime() < Date.now()) return res.redirect(`/verify-email.html?error=${encodeURIComponent("Verification link expired. Please create account again.")}`);
  if(await User.exists({email:pending.email})){
    await PendingSignup.deleteOne({_id:pending._id});
    return res.redirect(`/login.html?verified=1`);
  }
  const user = await User.create({
    name:pending.name,
    email:pending.email,
    phone:pending.phone,
    role:"customer",
    passwordHash:pending.passwordHash,
    provider:"email",
    emailVerified:true,
    status:"active"
  });
  await PendingSignup.deleteOne({_id:pending._id});
  await notifyMainAdmin({type:"customer-email-verified", title:"Customer Account Verified", message:`${user.name || user.email} verified email and created customer account`, meta:{userId:String(user._id)}}, user);
  return res.redirect(`/login.html?verified=1`);
});

app.post("/api/auth/google", async(req,res)=>{
  const email = String(req.body.email || "").toLowerCase().trim();
  if(!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({success:false,message:"Google email not found"});
  let user = await User.findOne({email});
  if(!user) user = await User.create({ name:req.body.name || email.split("@")[0], email, photoURL:req.body.photoURL, provider:"google", role:"customer", emailVerified:true, status:"active" });
  const token = signToken({ id:String(user._id), role:user.role, email:user.email });
  res.json({success:true, token, user:publicUser(user)});
});
app.post("/api/auth/forgot-password", async(req,res)=>{
  const email=String(req.body.email||"").toLowerCase().trim();
  const user = await User.findOne({email});
  if(user){
    const resetToken = randomToken(32);
    user.resetCode = hashPassword(resetToken);
    user.resetExpires = new Date(Date.now()+30*60*1000);
    await user.save();
    const resetUrl = appUrl(`/reset-password.html?token=${encodeURIComponent(resetToken)}&email=${encodeURIComponent(email)}`);
    await sendMailSafe({
      from:`"NextSure" <${process.env.MAIL_USER || "nextsure.xyz@gmail.com"}>`,
      to:email,
      subject:"Reset your NextSure password",
      html:`<h2>Reset your NextSure password</h2><p>Click the button below to set a new password.</p><p><a style="background:#4f46e5;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none" href="${resetUrl}">Reset Password</a></p><p>This link is valid for 30 minutes.</p><p>${resetUrl}</p>`
    });
    console.log(`Password reset link for ${email}: ${resetUrl}`);
  }
  res.json({success:true, message:"If the email exists, password reset link has been sent. Localhost হলে server console-এ link দেখুন."});
});

app.post("/api/auth/reset-password", async(req,res)=>{
  const email = String(req.body.email || "").toLowerCase().trim();
  const token = String(req.body.token || req.body.code || "").trim();
  const newPassword = String(req.body.newPassword || "");
  const confirmPassword = String(req.body.confirmPassword || "");
  if(!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({success:false,message:"Valid email required"});
  if(!token) return res.status(400).json({success:false,message:"Reset link token missing. Please use the email link again."});
  if(!isStrongPassword(newPassword)) return res.status(400).json({success:false,message:"Strong password required: 8+ chars, uppercase, lowercase, number and special character."});
  if(newPassword !== confirmPassword) return res.status(400).json({success:false,message:"Password and confirm password do not match"});
  const user = await User.findOne({email});
  if(!user || !user.resetCode || !user.resetExpires) return res.status(400).json({success:false,message:"Reset request not found. Please try Forgot password again."});
  if(new Date(user.resetExpires).getTime() < Date.now()) return res.status(400).json({success:false,message:"Reset link expired. Please try Forgot password again."});
  if(user.resetCode !== hashPassword(token)) return res.status(400).json({success:false,message:"Invalid reset link"});
  user.passwordHash = hashPassword(newPassword);
  user.resetCode = undefined;
  user.resetExpires = undefined;
  user.emailVerified = true;
  await user.save();
  res.json({success:true,message:"Password reset successful. Please login with your new password."});
});
app.get("/api/auth/me", auth, (req,res)=>res.json({success:true, user:publicUser(req.user)}));
app.get("/api/notifications", auth, requireRole("main-admin"), async(req,res)=>{
  const limit = Math.min(Number(req.query.limit || 20), 80);
  const q = { targetRole:"main-admin" };
  if(req.query.after){
    const d = new Date(req.query.after);
    if(!isNaN(d.getTime())) q.createdAt = { $gt:d };
  }
  const notifications = await Notification.find(q).sort({createdAt:-1}).limit(limit);
  res.json({success:true, notifications});
});
app.put("/api/auth/profile", auth, async(req,res)=>{
  const allowed = ["name","phone","address","agencyName","branchName","companyName","personalName"];
  const changed=[];
  for(const k of allowed) if(req.body[k] !== undefined && String(req.user[k]||"") !== String(req.body[k]||"")){ req.user[k] = req.body[k]; changed.push(k); }
  await req.user.save();
  if(changed.length) await notifyMainAdmin({type:"profile-update", title:"Profile Updated", message:`${req.user.name || req.user.email} updated profile: ${changed.join(", ")}`, meta:{changed}}, req.user);
  res.json({success:true, user:publicUser(req.user)});
});
app.get("/api/users/branches", auth, requireRole("main-admin"), async(req,res)=>{
  const branches = await User.find({role:"branch-admin", status:"active"}).sort({name:1});
  res.json({success:true, branches:branches.map(publicUser)});
});
app.get("/api/users/agencies", auth, requireRole("main-admin"), async(req,res)=>{
  const agencies = await User.find({role:"agency", status:"active"}).sort({agencyName:1, name:1});
  res.json({success:true, agencies:agencies.map(publicUser)});
});

app.get("/api/users", auth, requireRole("main-admin"), async(req,res)=>{
  const role = String(req.query.role || "").trim();
  const q = role ? { role } : { role: { $in:["main-admin","branch-admin","agency","customer"] } };
  const users = await User.find(q).sort({role:1, name:1, createdAt:-1});
  res.json({ success:true, users:users.map(publicUser) });
});

app.get("/api/users/:id", auth, requireRole("main-admin"), async(req,res)=>{
  const user = await User.findById(req.params.id);
  if(!user) return res.status(404).json({success:false,message:"User not found"});
  res.json({success:true,user:publicUser(user)});
});

function validatePermissionBody(body, file, existingUser=null){
  const role = ["main-admin","branch-admin","agency","customer"].includes(body.role) ? body.role : (existingUser?.role || "customer");
  const status = body.status || existingUser?.status || "active";
  if(role === "branch-admin" && status === "active"){
    if(!String(body.branchName || existingUser?.branchName || "").trim()) return "Branch Name required before enabling Branch Admin permission";
  }
  if(role === "agency" && status === "active"){
    if(!String(body.agencyName || existingUser?.agencyName || "").trim()) return "Agency Name required before enabling Agency permission";
    if(!String(body.companyName || existingUser?.companyName || "").trim()) return "Company Name required before enabling Agency permission";
    if(!String(body.personalName || existingUser?.personalName || body.name || existingUser?.name || "").trim()) return "Personal Name required before enabling Agency permission";
    if(!(file || existingUser?.visitingCard)) return "Visiting Card upload required before enabling Agency permission";
  }
  return "";
}

app.post("/api/users", auth, requireRole("main-admin"), upload.single("visitingCard"), async(req,res)=>{
  const email = String(req.body.email || "").toLowerCase().trim();
  const password = String(req.body.password || "");
  const role = ["main-admin","branch-admin","agency","customer"].includes(req.body.role) ? req.body.role : "customer";
  if(!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({success:false,message:"Valid email required"});
  if(password.length < 6) return res.status(400).json({success:false,message:"Password minimum 6 character required"});
  if(await User.exists({email})) return res.status(409).json({success:false,message:"This email already exists"});
  const validationError = validatePermissionBody({...req.body, role}, req.file, null);
  if(validationError) return res.status(400).json({success:false,message:validationError});
  const user = await User.create({
    name:req.body.name || req.body.personalName || email.split("@")[0],
    email,
    phone:req.body.phone,
    address:req.body.address,
    role,
    branchName:req.body.branchName,
    agencyName:req.body.agencyName,
    companyName:req.body.companyName,
    personalName:req.body.personalName,
    visitingCard:req.file ? `/uploads/${req.file.filename}` : undefined,
    permissionNote:req.body.permissionNote,
    passwordHash:hashPassword(password),
    status:req.body.status || "active"
  });
  await notifyMainAdmin({type:"permission-create", title:"Permission User Created", message:`${req.user.name || req.user.email} created ${role} account for ${user.name || user.email}`, meta:{userId:String(user._id), role:user.role, status:user.status}}, req.user);
  res.json({success:true,user:publicUser(user)});
});

app.put("/api/users/:id", auth, requireRole("main-admin"), upload.single("visitingCard"), async(req,res)=>{
  const user = await User.findById(req.params.id);
  if(!user) return res.status(404).json({success:false,message:"User not found"});
  const nextRole = ["main-admin","branch-admin","agency","customer"].includes(req.body.role) ? req.body.role : user.role;
  if(String(user._id) === String(req.user._id) && (nextRole !== "main-admin" || req.body.status === "disabled")) {
    return res.status(403).json({success:false,message:"You cannot remove or disable your own Main Admin access"});
  }
  const validationError = validatePermissionBody({...req.body, role:nextRole}, req.file, user);
  if(validationError) return res.status(400).json({success:false,message:validationError});
  ["name","phone","address","branchName","agencyName","companyName","personalName","status","permissionNote"].forEach(k=>{ if(req.body[k] !== undefined) user[k] = req.body[k]; });
  user.role = nextRole;
  if(req.file) user.visitingCard = `/uploads/${req.file.filename}`;
  if(req.body.email){
    const email = String(req.body.email).toLowerCase().trim();
    if(!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({success:false,message:"Valid email required"});
    user.email = email;
  }
  if(req.body.password){
    if(String(req.body.password).length < 6) return res.status(400).json({success:false,message:"Password minimum 6 character required"});
    user.passwordHash = hashPassword(req.body.password);
  }
  await user.save();
  await notifyMainAdmin({type:"permission-update", title:"Permission Updated", message:`${req.user.name || req.user.email} updated ${user.role} permission: ${user.name || user.email}`, meta:{userId:String(user._id), role:user.role, status:user.status}}, req.user);
  res.json({success:true,user:publicUser(user)});
});

app.delete("/api/users/:id", auth, requireRole("main-admin"), async(req,res)=>{
  const user = await User.findById(req.params.id);
  if(!user) return res.status(404).json({success:false,message:"User not found"});
  if(String(user._id) === String(req.user._id)) return res.status(403).json({success:false,message:"You cannot delete your own account"});
  if(user.role === "main-admin") {
    const adminCount = await User.countDocuments({role:"main-admin", status:"active"});
    if(adminCount <= 1) return res.status(403).json({success:false,message:"At least one active Main Admin must remain"});
  }
  await User.findByIdAndDelete(req.params.id);
  await notifyMainAdmin({type:"permission-delete", title:"Permission User Deleted", message:`${req.user.name || req.user.email} deleted ${user.role} account: ${user.name || user.email}`, meta:{userId:String(user._id), role:user.role}}, req.user);
  res.json({success:true});
});

app.post("/api/save-order", auth, upload.single("passportFile"), async(req,res)=>{
  try{
    const body=req.body; let calc={}; try{ if(body.calc) calc=JSON.parse(body.calc); }catch(e){}
    const orderId = body.orderId && !(await Order.exists({orderId:body.orderId})) ? body.orderId : await uniqueOrderId();
    const order = await Order.create({
      orderId, customerName:body.customerName, contact:body.contact, email:body.email || req.user.email, dob:body.dob,
      age:calc.age || body.age, country:body.country, occupation:body.occupation, travelDate:body.travelDate, address:body.address,
      company:body.company, plan:calc.plan || body.plan, duration:calc.days || body.duration, multiplier:calc.multiplier || body.multiplier,
      offer:calc.adminDiscount || body.offer, total:calc.totalPayable || body.total, passportFile:req.file ? `/uploads/${req.file.filename}` : null,
      calc, createdById:String(req.user._id), createdByEmail:req.user.email, createdByName:req.user.name, createdByRole:req.user.role
    });
    await sendMailSafe({from:`"NextSure" <${process.env.MAIL_USER || "nextsure.xyz@gmail.com"}>`, to:order.email, subject:`NextSure order received - ${order.orderId}`, html:`<h2>Hello ${order.customerName}</h2><p>Your order <b>${order.orderId}</b> has been received.</p><p>Total: ৳${order.total||0}</p>`});
    await notifyMainAdmin({type:"order-created", title:"New Order Confirmed", message:`${req.user.name || req.user.email} created order ${order.orderId} (${order.customerName || "Customer"})`, orderId:order.orderId, meta:{total:order.total, role:req.user.role}}, req.user);
    res.json({success:true, message:"Order saved", order});
  }catch(err){ res.status(500).json({success:false,message:err.message}); }
});
app.get("/api/get-orders", auth, async(req,res)=>{
  const all = await Order.find().sort({createdAt:-1});
  res.json(all.filter(o=>canSeeOrder(req.user,o)));
});
app.get("/api/orders/:orderId", auth, async(req,res)=>{
  const order=await Order.findOne({orderId:req.params.orderId});
  if(!order) return res.status(404).json({success:false,message:"Order not found"});
  if(!canSeeOrder(req.user,order)) return res.status(403).json({success:false,message:"Permission denied"});
  res.json({success:true, order});
});
app.post("/api/orders/update", auth, upload.single("policyPdf"), async(req,res)=>{
  const order=await Order.findOne({orderId:req.body.orderId});
  if(!order) return res.status(404).json({success:false,message:"Order not found"});
  const before = { status:order.status, policyNumber:order.policyNumber, mrNumber:order.mrNumber, policyPdf:order.policyPdf, total:order.total };
  if(req.user.role === "branch-admin"){
    if(!canSeeOrder(req.user, order)) return res.status(403).json({success:false,message:"Permission denied"});
    ["policyNumber","mrNumber","status"].forEach(k=>{ if(req.body[k]!==undefined) order[k]=req.body[k]; });
    if(req.file) order.policyPdf = `/uploads/${req.file.filename}`;
  } else if(req.user.role === "main-admin"){
    const fields=["customerName","contact","email","dob","age","country","occupation","travelDate","address","company","plan","duration","multiplier","offer","total","status","policyNumber","mrNumber"];
    fields.forEach(k=>{ if(req.body[k]!==undefined) order[k]=req.body[k]; });
    if(req.body.calc){ try{ order.calc = JSON.parse(req.body.calc); }catch(e){} }
    // Main Admin will not upload policy PDF here. Policy PDF upload is branch-admin only.
  } else {
    if(String(order.createdById)!==String(req.user._id)) return res.status(403).json({success:false,message:"Permission denied"});
    ["customerName","contact","email","address","travelDate"].forEach(k=>{ if(req.body[k]!==undefined) order[k]=req.body[k]; });
  }
  await order.save();
  const changed=[];
  ["status","policyNumber","mrNumber","policyPdf","total"].forEach(k=>{ if(String(before[k]||"") !== String(order[k]||"")) changed.push(k); });
  await notifyMainAdmin({type:req.user.role==="branch-admin"?"policy-update":"order-update", title:req.user.role==="branch-admin"?"Policy/Status Updated":"Order Updated", message:`${req.user.name || req.user.email} updated ${order.orderId}${changed.length?` (${changed.join(", ")})`:""}`, orderId:order.orderId, policyNumber:order.policyNumber, meta:{changed,status:order.status, policyPdf:order.policyPdf}}, req.user);
  res.json({success:true, order});
});
app.post("/api/update-status", auth, requireRole("main-admin","branch-admin"), async(req,res)=>{
  const order=await Order.findOne({orderId:req.body.orderId});
  if(!order) return res.status(404).json({success:false,message:"Order not found"});
  if(req.user.role === "branch-admin" && !canSeeOrder(req.user,order)) return res.status(403).json({success:false,message:"Permission denied"});
  const oldStatus = order.status;
  order.status = req.body.status || order.status; await order.save();
  await notifyMainAdmin({type:"status-update", title:"Status Updated", message:`${req.user.name || req.user.email} changed ${order.orderId} status: ${oldStatus || "—"} → ${order.status}`, orderId:order.orderId, policyNumber:order.policyNumber, meta:{oldStatus,newStatus:order.status}}, req.user);
  res.json({success:true, order});
});
app.post("/api/delete-order", auth, requireRole("main-admin"), async(req,res)=>{ const deleted=await Order.findOneAndDelete({orderId:req.body.orderId}); if(deleted) await notifyMainAdmin({type:"order-delete", title:"Order Deleted", message:`${req.user.name || req.user.email} deleted order ${deleted.orderId}`, orderId:deleted.orderId}, req.user); res.json({success:true}); });
app.post("/api/orders/assign-branch", auth, requireRole("main-admin"), async(req,res)=>{
  const order=await Order.findOne({orderId:req.body.orderId}); const branch=await User.findById(req.body.branchId);
  if(!order || !branch || branch.role!=="branch-admin") return res.status(404).json({success:false,message:"Order or branch not found"});
  order.assignedBranchId=String(branch._id); order.assignedBranchEmail=branch.email; order.assignedBranchName=branch.branchName || branch.name; order.assignedAt=new Date(); await order.save();
  await notifyMainAdmin({type:"branch-assign", title:"Order Sent to Branch", message:`${req.user.name || req.user.email} sent ${order.orderId} to branch ${order.assignedBranchName}`, orderId:order.orderId, meta:{branchId:String(branch._id), branchEmail:branch.email}}, req.user);
  res.json({success:true, order});
});
app.post("/api/orders/assign-agency", auth, requireRole("main-admin"), async(req,res)=>{
  const order=await Order.findOne({orderId:req.body.orderId}); const agency=await User.findById(req.body.agencyId);
  if(!order || !agency || agency.role!=="agency") return res.status(404).json({success:false,message:"Order or agency not found"});
  if(agency.status === "disabled") return res.status(400).json({success:false,message:"Agency permission is disabled"});
  order.assignedAgencyId=String(agency._id); order.assignedAgencyEmail=agency.email; order.assignedAgencyName=agency.agencyName || agency.companyName || agency.name; order.assignedAgencyAt=new Date();
  await order.save();
  await notifyMainAdmin({type:"agency-assign", title:"Order Sent to Agency", message:`${req.user.name || req.user.email} sent ${order.orderId} to agency ${order.assignedAgencyName}`, orderId:order.orderId, meta:{agencyId:String(agency._id), agencyEmail:agency.email}}, req.user);
  res.json({success:true, order});
});
async function resolveBillParty(order){
  let billedToName = order.customerName || "Customer";
  let billedToAddress = order.address || "";
  let agencyName = "";
  let agencyAddress = "";
  if(order.assignedAgencyId || order.assignedAgencyEmail || order.createdByRole === "agency"){
    const query = [];
    if(order.assignedAgencyId && mongoose.isValidObjectId(order.assignedAgencyId)) query.push({ _id: order.assignedAgencyId });
    if(order.assignedAgencyEmail) query.push({ email: String(order.assignedAgencyEmail).toLowerCase() });
    if(order.createdByRole === "agency" && order.createdById && mongoose.isValidObjectId(order.createdById)) query.push({ _id: order.createdById });
    if(order.createdByRole === "agency" && order.createdByEmail) query.push({ email: String(order.createdByEmail).toLowerCase() });
    const creator = query.length ? await User.findOne({ $or: query }) : null;
    agencyName = (creator && (creator.agencyName || creator.companyName || creator.name)) || order.assignedAgencyName || order.createdByName || "Agency";
    agencyAddress = (creator && creator.address) || "";
    billedToName = agencyName;
    billedToAddress = agencyAddress;
  }
  return { billedToName, billedToAddress, agencyName, agencyAddress };
}

function orderBillNumbers(order){
  const calc = order.calc || {};
  const net = Number(calc.discountNet ?? calc.net ?? 0);
  const vat = Number(calc.vat ?? 0);
  const gross = Number(calc.gross ?? (net + vat));
  const discount = Number(calc.specialDiscountAmount ?? calc.discount ?? 0);
  const payable = Number(calc.totalPayable ?? order.total ?? (net + vat));
  return { net, vat, gross, discount, payable };
}

async function createBillFromOrders(orders, adminUser){
  const cleanOrders = (orders || []).filter(Boolean);
  if(!cleanOrders.length) throw new Error("No orders found for bill");

  const parties = await Promise.all(cleanOrders.map(o => resolveBillParty(o)));
  const uniqueParties = [...new Set(parties.map(p => `${p.billedToName}|||${p.billedToAddress}`))];
  const billedToName = uniqueParties.length === 1 ? parties[0].billedToName : `Multiple Selected Orders (${cleanOrders.length})`;
  const billedToAddress = uniqueParties.length === 1 ? parties[0].billedToAddress : "";

  const items = cleanOrders.map((order, idx) => {
    const calc = order.calc || {};
    const nums = orderBillNumbers(order);
    const party = parties[idx];
    return {
      no: idx + 1,
      orderId: order.orderId,
      fullName: order.customerName || "",
      country: order.country || "",
      policyName: calc.plan || order.plan || "",
      duration: calc.days || order.duration || "",
      net: nums.net,
      vat: nums.vat,
      total: nums.gross,
      discountAmount: nums.discount,
      totalPayable: nums.payable,
      billedToName: party.billedToName,
      billedToAddress: party.billedToAddress
    };
  });

  const summary = {
    orders: items.length,
    netPremium: items.reduce((a,x)=>a+Number(x.net||0),0),
    vat: items.reduce((a,x)=>a+Number(x.vat||0),0),
    grossPremium: items.reduce((a,x)=>a+Number(x.total||0),0),
    serviceCharge: 0,
    discount: items.reduce((a,x)=>a+Number(x.discountAmount||0),0),
    totalAmount: items.reduce((a,x)=>a+Number(x.totalPayable||0),0)
  };

  return await Bill.create({
    billId: await uniqueBillId(),
    billType: items.length > 1 ? "combined" : "single",
    orderId: items[0].orderId,
    orderRef: String(cleanOrders[0]._id),
    orderIds: items.map(x=>x.orderId),
    orderCount: items.length,
    customerName: items.length === 1 ? items[0].fullName : "",
    customerAddress: items.length === 1 ? billedToAddress : "",
    agencyName: parties[0].agencyName || "",
    agencyAddress: parties[0].agencyAddress || "",
    billedToName,
    billedToAddress,
    policyName: items.map(x=>x.policyName).filter(Boolean).join(", "),
    country: items.map(x=>x.country).filter(Boolean).join(", "),
    duration: items.map(x=>x.duration).filter(Boolean).join(", "),
    net: summary.netPremium,
    vat: summary.vat,
    total: summary.grossPremium,
    discountAmount: summary.discount,
    totalPayable: summary.totalAmount,
    payableInWords: n2w(summary.totalAmount),
    summary,
    items,
    createdById: String(adminUser._id),
    createdByEmail: adminUser.email
  });
}

async function createBillFromOrder(order, adminUser){
  return await createBillFromOrders([order], adminUser);
}

app.post("/api/bills/create", auth, requireRole("main-admin"), async(req,res)=>{
  const order=await Order.findOne({orderId:req.body.orderId});
  if(!order) return res.status(404).json({success:false,message:"Order not found"});
  const bill = await createBillFromOrder(order, req.user);
  await notifyMainAdmin({type:"bill-create", title:"Bill Created", message:`${req.user.name || req.user.email} created bill ${bill.billId} for order ${order.orderId}`, orderId:order.orderId, meta:{billId:bill.billId,totalPayable:bill.totalPayable}}, req.user);
  res.json({success:true,bill,url:`${CLIENT_URL}/bill.html?id=${bill.billId}`});
});
app.post("/api/bills/create-bulk", auth, requireRole("main-admin"), async(req,res)=>{
  const ids = Array.isArray(req.body.orderIds)
    ? [...new Set(req.body.orderIds.map(x=>String(x).trim()).filter(Boolean))]
    : [];
  if(!ids.length) return res.status(400).json({success:false,message:"Select at least one Order ID"});

  const orders = await Order.find({ orderId: { $in: ids } });
  const byOrderId = new Map(orders.map(o => [o.orderId, o]));
  const missing = ids.filter(id => !byOrderId.has(id));
  const selectedOrders = ids.map(id => byOrderId.get(id)).filter(Boolean);
  if(!selectedOrders.length) return res.status(404).json({success:false,message:"No valid selected orders found"});

  const bill = await createBillFromOrders(selectedOrders, req.user);
  await notifyMainAdmin({type:"bill-create", title:"Bulk Bill Created", message:`${req.user.name || req.user.email} created bill ${bill.billId} with ${selectedOrders.length} selected orders`, orderId:selectedOrders.map(o=>o.orderId).join(", "), meta:{billId:bill.billId, selectedOrderCount:selectedOrders.length, totalPayable:bill.totalPayable}}, req.user);
  res.json({
    success:true,
    count:selectedOrders.length,
    selectedOrderCount:selectedOrders.length,
    bill,
    missing,
    url:`${CLIENT_URL}/bill.html?id=${bill.billId}`
  });
});
app.get("/api/bills/:billId", async(req,res)=>{ const bill=await Bill.findOne({billId:req.params.billId}); if(!bill) return res.status(404).json({success:false,message:"Bill not found"}); res.json({success:true,bill}); });

app.get("/", (req,res)=>res.sendFile(path.join(__dirname,"public","index.html")));

// Local/cPanel run: node server.js
// Vercel/Netlify serverless import: module.exports = app
if (require.main === module) {
  app.listen(PORT, ()=>console.log(`🚀 Server running at port: ${PORT}`));
}

module.exports = app;
