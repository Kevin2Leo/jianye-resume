import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, Eye, EyeOff, FolderInput, LockKeyhole, LogOut, Mail, UserRound } from 'lucide-react'
import { claimLegacy, getSession, resumeApi, signIn, signOut } from './api'
import { createLibrary } from './resumes'

const tabs = typeof BroadcastChannel === 'function' ? new BroadcastChannel('jianye:auth') : null

function Cover() {
  return <div className="auth-cover" aria-hidden="true">
    <div className="auth-art">
      <div className="auth-sheet">
        <div className="auth-head">
          <div><b>林知夏</b><span>求职意向 · 产品经理</span></div>
          <img src="/sample.png" alt=""/>
        </div>
        {['教育背景', '工作经历', '项目经历'].map((name,i)=><div className="auth-section" key={name}>
          <b>{name}</b><i/><i/>{i===1&&<i/>}<i/>
        </div>)}
      </div>
      <div className="auth-swatches">{['#166558','#376689','#c08a57','#ad6171'].map(background=>
        <i key={background} style={{background}}/>)}</div>
    </div>
  </div>
}

function Login({onSession, notice}) {
  const [register, setRegister] = useState(false)
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [email, setEmail] = useState('')
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const data = new FormData(event.currentTarget)
    const password = data.get('password')
    if (register && password !== data.get('confirm')) return setError('两次输入的密码不一致')
    if (!password.trim()) return setError('密码不能全为空格')
    setBusy(true)
    setError('')
    try {
      const session = await signIn(email.trim(), password, register)
      tabs?.postMessage('changed')
      onSession(session)
    } catch (e) {
      setError(({400:'请检查邮箱格式和密码长度',401:'邮箱或密码不正确',403:'登录状态已变化，请刷新页面后再试',
        409:'该邮箱已注册，请直接登录',429:'请求过于频繁，请稍后再试'})[e.status] || '暂时无法连接服务，请稍后重试')
    } finally { setBusy(false) }
  }
  return <main className="auth">
    <div className="logo auth-logo"><img src="/logo.svg" alt=""/>简页</div>
    <Cover/>
    <div className="auth-panel">
      <form onSubmit={submit}>
        <h1>{register?'创建账号':'欢迎回来'}</h1>
        <p>{register?'注册简页，开始制作你的第一份简历。':'登录简页，继续编辑你的简历。'}</p>
        <fieldset disabled={busy}>
          <label>邮箱
            <span className="auth-input"><Mail/>
              <input type="email" name="email" autoComplete="username" placeholder="请输入邮箱地址"
                maxLength={254} required value={email} onChange={e=>setEmail(e.target.value)}/>
            </span>
          </label>
          <label>密码
            <span className="auth-input"><LockKeyhole/>
              <input key={String(register)} type={visible?'text':'password'} name="password"
                autoComplete={register?'new-password':'current-password'} required maxLength={128}
                minLength={register?10:1} placeholder={register?'请设置 10 至 128 位密码':'请输入密码'}/>
              <button type="button" aria-label={visible?'隐藏密码':'显示密码'} onClick={()=>setVisible(!visible)}>
                {visible?<EyeOff/>:<Eye/>}
              </button>
            </span>
          </label>
          {register&&<label>确认密码
            <span className="auth-input"><LockKeyhole/>
              <input type="password" name="confirm" required maxLength={128} autoComplete="new-password" placeholder="再次输入密码"/>
            </span>
          </label>}
          {(error||notice)&&<div className="auth-error" role="alert">{error||notice}</div>}
          <button type="submit" className="primary">{busy?'请稍候…':register?'注册并登录':'登录'}<ArrowRight/></button>
          <div className="auth-switch">{register?'已有账号？':'还没有账号？'}
            <button type="button" className="link" onClick={()=>{setError('');setVisible(false);setRegister(!register)}}>
              {register?'直接登录':'注册账号'}
            </button>
          </div>
        </fieldset>
      </form>
    </div>
  </main>
}

export function AccountMenu({session, store, endSession, notify}) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const menu = useRef(null)
  useEffect(()=>{
    const outside = e => { if (!menu.current?.contains(e.target)) setOpen(false) }
    const escape = e => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return ()=>{
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [])
  async function act(importing) {
    if (busy) return
    const count = session.legacyCount
    if (importing && !window.confirm('将本浏览器原匿名工作区的 '+count+' 份简历（含回收站）迁入 '+session.user.email+'？请确认均为本人简历，迁入后其他账号无法再次领取。')) return
    setBusy(true)
    try {
      await store.sync()
      if (store.snapshot().pending.length) {
        if (importing) return notify('请先完成当前简历的同步')
        if (!window.confirm('尚有未同步的编辑。退出后请保留此标签页，用原账号重新登录以继续同步。确认退出？')) return
      }
      if (importing) {
        await claimLegacy(session)
        window.location.reload()
      } else {
        await signOut(session)
        tabs?.postMessage('changed')
        endSession()
      }
    } catch (e) {
      if (e.status === 401 || e.status === 403) return endSession('登录已失效，请重新登录')
      notify(importing?'未能迁入，请稍后重试':'退出失败，请检查网络后重试')
    } finally { setBusy(false) }
  }
  return <div className="account-menu" ref={menu}>
    <button className="account-avatar" aria-label="账号菜单" aria-expanded={open}
      title={session.user.email} onClick={()=>setOpen(!open)}>{session.user.email.charAt(0).toUpperCase()}</button>
    {open&&<div className="account-list">
      <div><UserRound size={16}/><span>{session.user.email}</span></div>
      {session.legacyCount>0&&<button disabled={busy} onClick={()=>act(true)}><FolderInput size={16}/>迁入旧版简历（{session.legacyCount}）</button>}
      <button disabled={busy} onClick={()=>act(false)}><LogOut size={16}/>退出登录</button>
    </div>}
  </div>
}

function SignedIn({session, endSession, editor:Editor}) {
  const [store, setStore] = useState(null)
  useEffect(()=>{
    const controller = new AbortController()
    const expire = () => endSession('登录状态已变化，请重新登录')
    const library = createLibrary({
      getItem: key => sessionStorage.getItem(key),
      setItem: (key, value) => sessionStorage.setItem(key, value)
    }, resumeApi(session, controller.signal), session.user.id, expire)
    const verify = async () => {
      try {
        const current = await getSession()
        if (!controller.signal.aborted && current.user?.id !== session.user.id) expire()
      } catch { /* Continue editing offline until the local inactivity timeout. */ }
    }
    let timer
    const resetTimer = () => {
      clearTimeout(timer)
      timer = setTimeout(expire, 30 * 60 * 1000)
    }
    resetTimer()
    const unsubscribe = library.subscribe(()=> {
      if (library.snapshot().status === '已同步') resetTimer()
    })
    window.addEventListener('online', library.sync)
    window.addEventListener('focus', verify)
    window.addEventListener('pageshow', verify)
    library.sync().then(()=>{ if (!controller.signal.aborted) setStore(library) })
    return () => {
      controller.abort()
      library.dispose()
      clearTimeout(timer)
      unsubscribe()
      window.removeEventListener('online', library.sync)
      window.removeEventListener('focus', verify)
      window.removeEventListener('pageshow', verify)
    }
  }, [session, endSession])
  if (!store) return <div className="empty">正在打开简历…</div>
  return <Editor store={store} session={session} endSession={endSession}/>
}

export function AccountGate({editor}) {
  const [session, setSession] = useState(undefined)
  const [notice, setNotice] = useState('')
  const endSession = useCallback((reason='')=>{
    setSession(null)
    setNotice(reason)
  },[])
  useEffect(()=>{
    let active = true
    getSession().then(data=>{ if (active) setSession(data.user?data:null) })
      .catch(()=>{ if (active) endSession('暂时无法连接服务，请检查后端是否启动') })
    const changed = () => {
      active = false
      endSession('其他标签页已切换登录状态，请刷新页面')
    }
    tabs?.addEventListener('message', changed)
    return ()=>{ active = false; tabs?.removeEventListener('message', changed) }
  }, [endSession])
  if (session === undefined) return <div className="empty">正在检查登录状态…</div>
  if (!session) return <Login notice={notice} onSession={setSession}/>
  return <SignedIn key={session.user.id} session={session} editor={editor} endSession={endSession}/>
}
