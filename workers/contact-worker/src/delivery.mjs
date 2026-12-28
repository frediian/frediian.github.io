// Shared by the CV Worker and the private contact entry point.
const subjects = {
  job:'Oportunidad laboral', interview:'Entrevista de trabajo',
  technical:'Consultoría de TI', general:'Consulta de proyecto'
}
const profiles = {
  'it-leadership':'Liderazgo y gestión de TI', backend:'Backend .NET y SQL Server',
  'full-stack':'Full Stack y móvil', 'it-operations':'Infraestructura y seguridad de TI'
}
export const email = value => typeof value === 'string' && value.length <= 254 &&
  /^[a-z0-9_+.-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(value)

export function contactHref(env,channel) {
  if (channel === 'linkedin') {
    const url = env.LINKEDIN_URL?.trim()
    return /^https:\/\/www\.linkedin\.com\/in\/[a-z0-9_-]+\/?$/i.test(url) ? url : null
  }
  if (channel === 'whatsapp') {
    const number = (env.WHATSAPP_NUMBER || env.WHATSAPP || '').replace(/[\s+()-]+/g, '')
    return /^\d{8,15}$/.test(number) ? 'https://wa.me/' + number : null
  }
  return null
}

async function deliver(env,fields) {
  const from = (env.EMAIL_FROM || env.MAIL_FROM)?.trim()
  const key = (env.RESEND_API_KEY || env.RESEND_KEY)?.trim()
  if (!key || !from || /[\r\n]/.test(from)) return 'mail_config'
  try {
    const result = await fetch('https://api.resend.com/emails', {
      method:'POST', headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
      redirect:'manual', signal:AbortSignal.timeout(10000),
      body:JSON.stringify({from,...fields})
    })
    return result.ok ? true : 'mail_provider'
  } catch { return 'mail_provider' }
}

export async function sendInquiry(env,intent,message,replyTo) {
  if (!Object.hasOwn(subjects,intent) || typeof message!=='string' || !message.trim() ||
      message.length>1200 || !email(replyTo)) return 'invalid_contact'
  const to=env.CONTACT_EMAIL?.trim()
  if (!email(to)) return 'mail_config'
  return deliver(env,{to:[to], reply_to:replyTo,subject:'Frediian — '+subjects[intent],text:message.trim()})
}

export async function sendCv(env,recipient,profile,files) {
  if (!email(recipient) || !Object.hasOwn(profiles,profile)) return false
  if (!Array.isArray(files) || files.length!==2 || !files.every(value =>
    typeof value==='string' && value.length<=2000000 && /^JVBERi0[A-Za-z0-9+/]*={0,2}$/.test(value))) return false
  const attachments=['es','en'].map((lang,i)=>({filename:profile+'-'+lang+'.pdf',content:files[i]}))
  return deliver(env,{to:[recipient],subject:'Frediian — CV · '+profiles[profile]+' (ES / EN)',
    text:'Adjunto encontrarás el perfil solicitado en español e inglés.\nThe requested résumé is attached in Spanish and English.',attachments})
}
