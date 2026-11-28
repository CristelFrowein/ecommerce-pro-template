import { useId } from "react"
import "./ProductAttributeFields.css"

const presets = ["Color", "Talle", "Marca", "Modelo", "Material", "Garantía", "Medidas",
  "Peso", "Capacidad", "Compatibilidad", "Potencia", "Voltaje", "Tipo"]

export default function ProductAttributeFields({ attributes: value, onChange }) {
  const id = useId()
  const attributes = value ?? []

  function change(index, patch) {
    onChange(attributes.map((attribute, position) => position === index ? { ...attribute, ...patch } : attribute))
  }

  function changeOptions(index, options) {
    change(index, { options })
  }

  function add(preset) {
    const name = preset === "custom" ? "" : preset
    const choice = ["Color", "Talle"].includes(name)
    onChange([...attributes, choice
      ? { name, type: "select", options: [""], required: true }
      : { name, type: "info", value: "" }])
  }

  return <section className="product-attribute-fields" aria-labelledby={id}>
    <h4 id={id}>Características y opciones</h4>
    {attributes.map((attribute, index) => <div className="attribute-editor-card" key={index}>
      <div className="attribute-editor-grid">
        <label>Nombre
          <input value={attribute.name ?? ""} placeholder="Ej. Compatibilidad"
            onChange={event => change(index, { name: event.target.value })} />
        </label>
        <label>Tipo
          <select value={attribute.type} onChange={event => change(index, event.target.value === "select"
            ? { type: "select", options: attribute.options?.length ? attribute.options : [""], required: attribute.required !== false }
            : { type: "info" })}>
            <option value="info">Información</option>
            <option value="select">El cliente elige</option>
          </select>
        </label>
      </div>
      {attribute.type === "select" ? <>
        {(attribute.options || []).map((option, optionIndex) => <div className="attribute-editor-option" key={optionIndex}>
          <label>Opción {optionIndex + 1}
            <input value={option} placeholder="Ej. Negro" onChange={event => changeOptions(index,
              attribute.options.map((item, position) => position === optionIndex ? event.target.value : item))} />
          </label>
          <button type="button" onClick={() => changeOptions(index,
            attribute.options.filter((_, position) => position !== optionIndex))}>Quitar opción</button>
        </div>)}
        <button type="button" onClick={() => changeOptions(index, [...(attribute.options || []), ""])}>Agregar opción</button>
        <label className="attribute-editor-check"><input type="checkbox" checked={attribute.required !== false}
          onChange={event => change(index, { required: event.target.checked })} /> Elección obligatoria</label>
      </> : <label>Valor
        <input value={attribute.value ?? ""} placeholder="Ej. 6 meses"
          onChange={event => change(index, { value: event.target.value })} />
      </label>}
      <button type="button" onClick={() => onChange(attributes.filter((_, position) => position !== index))}>
        Quitar característica
      </button>
    </div>)}
    <label>Agregar característica
      <select value="" onChange={event => event.target.value && add(event.target.value)}>
        <option value="" disabled>Elegí una característica</option>
        {presets.filter(name => !attributes.some(attribute => attribute.name?.trim().toLowerCase() === name.toLowerCase()))
          .map(name => <option key={name} value={name}>{name}</option>)}
        <option value="custom">Personalizada</option>
      </select>
    </label>
  </section>
}
