import { SemanticPageSnapshot, PageHeading, FormFieldInfo } from '../types/dom-schema';

export class DOMParserEngine {
  public parseCurrentPage(): SemanticPageSnapshot {
    return {
      title: document.title || 'Página sin título',
      url: window.location.href,
      headings: this.extractHeadings(),
      mainTextSummary: this.extractReadableBlocks(),
      fields: this.extractFormFields(),
    };
  }

  private extractHeadings(): PageHeading[] {
    const headingElements = Array.from(
      document.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]')
    );
    return headingElements
      .filter((el) => this.isElementVisible(el as HTMLElement))
      .map((el) => {
        const ariaLevel = el.getAttribute('aria-level');
        const level = ariaLevel
          ? parseInt(ariaLevel, 10)
          : parseInt(el.tagName.replace('H', ''), 10) || 2;
        return {
          level,
          text: (el.textContent || '').replace(/\s+/g, ' ').trim(),
        };
      })
      .filter((h) => h.text.length > 0);
  }

  private extractReadableBlocks(): string[] {
    const root = document.body;
    if (!root) return [];

    // Recorremos elementos con texto visible (incluyendo avisos, párrafos, secciones y pie de página)
    const candidates = Array.from(
      root.querySelectorAll('h1, h2, h3, h4, h5, h6, p, li, label, blockquote, footer, div, span')
    );

    const seenTexts = new Set<string>();
    const result: string[] = [];

    for (const el of candidates) {
      const htmlEl = el as HTMLElement;
      if (!this.isElementVisible(htmlEl)) continue;

      // Si es un contenedor grande (como div, section o footer) que ya tiene hijos de texto dentro,
      // evitamos meter el texto duplicado dos veces (una por el padre y otra por cada hijo).
      const hasChildTextElements = htmlEl.querySelector(
        'h1, h2, h3, h4, h5, h6, p, li, label, div'
      ) !== null;

      if (hasChildTextElements && (htmlEl.tagName === 'DIV' || htmlEl.tagName === 'FOOTER' || htmlEl.tagName === 'SECTION')) {
        continue;
      }

      const cleanText = (htmlEl.textContent || '').replace(/\s+/g, ' ').trim();
      if (cleanText.length < 3) continue;

      // Evita duplicados exactos o fragmentos ya incluidos
      if (seenTexts.has(cleanText)) continue;
      seenTexts.add(cleanText);
      result.push(cleanText);
    }

    return result;
  }

  private extractFormFields(): FormFieldInfo[] {
    const inputs = Array.from(document.querySelectorAll('input, textarea, select')) as HTMLElement[];

    return inputs
      .filter((el) => {
        const type = (el as HTMLInputElement).type;
        return (
          this.isElementVisible(el) &&
          type !== 'hidden' &&
          type !== 'submit' &&
          type !== 'button' &&
          type !== 'reset'
        );
      })
      .map((el, index) => {
        const inputEl = el as HTMLInputElement;
        return {
          id: inputEl.id || `va-auto-field-${index}`,
          tagName: inputEl.tagName.toLowerCase(),
          type: inputEl.type || 'text',
          label: this.resolveAccessibleLabel(inputEl),
          required:
            inputEl.hasAttribute('required') || inputEl.getAttribute('aria-required') === 'true',
          value: inputEl.value || '',
          placeholder: inputEl.placeholder || '',
          selector: this.buildUniqueSelector(inputEl, index),
        };
      });
  }

  private resolveAccessibleLabel(el: HTMLElement): string {
    const ariaLabel = el.getAttribute('aria-label');
    if (ariaLabel && ariaLabel.trim()) return ariaLabel.trim();

    const labelledBy = el.getAttribute('aria-labelledby');
    if (labelledBy) {
      const text = labelledBy
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent?.trim() || '')
        .join(' ')
        .trim();
      if (text) return text;
    }

    if (el.id) {
      const explicitLabel = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (explicitLabel?.textContent?.trim()) return explicitLabel.textContent.trim();
    }

    const parentLabel = el.closest('label');
    if (parentLabel?.textContent?.trim()) return parentLabel.textContent.trim();

    return (el as HTMLInputElement).placeholder || el.getAttribute('name') || 'Campo sin etiqueta';
  }

  private isElementVisible(el: HTMLElement): boolean {
    if (el.getAttribute('aria-hidden') === 'true') return false;
    const style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden' && el.offsetParent !== null;
  }

  private buildUniqueSelector(el: HTMLElement, fallbackIndex: number): string {
    if (el.id) return `#${CSS.escape(el.id)}`;
    const name = el.getAttribute('name');
    if (name) return `${el.tagName.toLowerCase()}[name="${CSS.escape(name)}"]`;
    el.setAttribute('data-va-index', String(fallbackIndex));
    return `[data-va-index="${fallbackIndex}"]`;
  }
}