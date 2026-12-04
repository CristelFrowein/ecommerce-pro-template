function PageLoader({ compact = false, label = "Cargando página" }) {
  return (
    <div
      className={`page-loader page-loader--${compact ? "compact" : "screen"}`}
      role="status"
      aria-label={label}
    >
      <img src="/favicon.svg" alt="" width={84} height={84} />
      <span className="page-loader-dots" aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
    </div>
  )
}

export default PageLoader
