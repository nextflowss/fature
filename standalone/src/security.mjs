import {createHash,randomBytes,scrypt,timingSafeEqual} from "node:crypto";
import {promisify} from "node:util";
const derive=promisify(scrypt);
export const tokenHash=token=>createHash("sha256").update(token).digest("hex");
export const newToken=()=>randomBytes(32).toString("base64url");
export const normalizedEmail=value=>typeof value==="string"?value.trim().toLowerCase():"";
export const validPassword=value=>typeof value==="string"&&value.length>=12&&value.length<=128;
export async function hashPassword(password){
 if(!validPassword(password))throw new Error("Invalid lab password");
 const salt=randomBytes(16).toString("hex");
 return salt+":"+(await derive(password,salt,64)).toString("hex");
}
export async function verifyPassword(password,stored){
 if(!validPassword(password)||typeof stored!=="string"||!/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(stored))return false;
 const [salt,expected]=stored.split(":");
 return timingSafeEqual(await derive(password,salt,64),Buffer.from(expected,"hex"));
}
export function assertLab(env,role){
 if(env.FATURE_RUNTIME!=="lab"||env.PGHOST!=="db"||env.PGPORT!=="5432"||env.PGDATABASE!=="fature_lab"||env.PGUSER!==role||!/^[a-f0-9]{64}$/.test(env.PGPASSWORD||""))
  throw new Error("Refusing to run outside the dedicated synthetic Docker lab");
}
