/**
 * InternPulse CSV Security & Formula Injection Defense (CWE-1236)
 * Sri Manakula Vinayagar Engineering College (Autonomous) — SMVEC
 *
 * Implements strict sanitization against CSV / Spreadsheet Formula Injection
 * across all export and import workflows. Neutralizes characters that trigger
 * dynamic formula execution in Microsoft Excel, LibreOffice Calc, and Google Sheets:
 * - Equals sign (=)
 * - Plus sign (+)
 * - Minus sign (-)
 * - At sign (@)
 * - Tab (\t) and carriage return (\r)
 *
 * Prepends a single quote (') to force spreadsheet interpreters to treat
 * cells as literal string values rather than executable expressions or DDE commands.
 */

export class CsvSecurity {
  /**
   * Formula injection trigger pattern: checks for leading whitespace followed by =, +, -, @, \t, or \r
   */
  private static readonly FORMULA_PREFIX_REGEX = /^\s*[=+\-@\t\r]/;

  /**
   * Determines if a raw value represents a potential formula injection payload
   */
  public static isFormulaInjection(value: unknown): boolean {
    if (value === null || value === undefined) return false;
    const str = String(value);
    return this.FORMULA_PREFIX_REGEX.test(str);
  }

  /**
   * Sanitizes a single cell value for CSV export according to RFC 4180 and CWE-1236.
   * Prepends a single quote if the value begins with a formula trigger character.
   * Wraps the cell in quotes if it contains commas, double quotes, newlines, or carriage returns.
   */
  public static sanitizeCell(cell: unknown): string {
    if (cell === null || cell === undefined) {
      return '';
    }

    let str = String(cell);

    // 1. Defend against CSV Formula Injection (CWE-1236)
    if (this.FORMULA_PREFIX_REGEX.test(str)) {
      str = `'${str}`;
    }

    // 2. RFC 4180 Escaping: Wrap in quotes if comma, double-quote, or newline is present
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }

    return str;
  }

  /**
   * Sanitizes an entire array of cells representing a CSV row.
   */
  public static sanitizeRow(cells: unknown[]): string {
    return cells.map((c) => this.sanitizeCell(c)).join(',');
  }

  /**
   * Sanitizes text input upon CSV import to prevent stored formula injection attacks
   * in database records and institutional dashboards.
   */
  public static sanitizeImportValue(val: string): {
    sanitized: string;
    wasSanitized: boolean;
    raw: string;
  } {
    const raw = val ?? '';
    const trimmed = raw.trim();
    if (this.FORMULA_PREFIX_REGEX.test(trimmed)) {
      // Prepend single quote to neutralize formula evaluation upon future exports/views
      return {
        sanitized: `'${trimmed}`,
        wasSanitized: true,
        raw,
      };
    }
    return {
      sanitized: raw,
      wasSanitized: false,
      raw,
    };
  }
}
