package com.cinelocal.android.core

import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.nio.charset.Charset
import java.nio.charset.CodingErrorAction

/**
 * Subtítulos de texto sin el estilo del archivo, para que todos se vean igual (como en la web y el escritorio):
 * los .ass/.ssa y .srt se pasan a un .srt limpio, sólo con cursivas, negritas y subrayados. VLC lo pinta
 * entonces con el estilo de Ajustes; un .ass lo pintaría libass con su letra, colores y tamaño.
 */
object SubClean {
    fun isText(path: String) = path.substringAfterLast('.').lowercase() in setOf("ass", "ssa", "srt")

    /** null si no hay nada que se pueda leer (se usa entonces el archivo tal cual) */
    fun toSrt(bytes: ByteArray): String? {
        val text = decode(bytes).removePrefix("\uFEFF").replace("\r\n", "\n").replace('\r', '\n')
        val cues = if (Regex("""(?im)^\[events]""").containsMatchIn(text)) fromAss(text) else fromSrt(text)
        if (cues.isEmpty()) return null
        return cues.sortedBy { it.start }.mapIndexed { i, c -> "${i + 1}\n${ts(c.start)} --> ${ts(c.end)}\n${c.text}\n" }.joinToString("\n")
    }

    private data class Cue(val start: Long, val end: Long, val text: String)

    /** UTF-8 si lo es; si no, Windows-1252 (muchos .srt en español) */
    private fun decode(b: ByteArray): String = try {
        Charsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT)
            .decode(ByteBuffer.wrap(b)).toString()
    } catch (_: CharacterCodingException) {
        String(b, Charset.forName("windows-1252"))
    }

    private fun fromAss(text: String): List<Cue> {
        var inEvents = false
        var fields = listOf("layer", "start", "end", "style", "name", "marginl", "marginr", "marginv", "effect", "text")
        val out = mutableListOf<Cue>()
        for (line in text.lineSequence()) {
            val t = line.trim()
            if (t.startsWith("[")) { inEvents = t.equals("[events]", ignoreCase = true); continue }
            if (!inEvents) continue
            if (t.startsWith("Format:", ignoreCase = true)) {
                fields = t.substringAfter(':').split(',').map { it.trim().lowercase() }
                continue
            }
            if (!t.startsWith("Dialogue:", ignoreCase = true)) continue
            val parts = t.substringAfter(':').split(',', limit = fields.size)
            if (parts.size < fields.size) continue
            val get = { k: String -> parts.getOrNull(fields.indexOf(k))?.trim() ?: "" }
            val raw = parts.last()
            if (Regex("""\\p[1-9]""").containsMatchIn(raw)) continue   // dibujos vectoriales, no texto
            val start = assTime(get("start")) ?: continue
            val end = assTime(get("end")) ?: continue
            val body = assText(raw)
            if (body.isNotBlank() && end > start) out += Cue(start, end, body)
        }
        // la misma frase partida en varias capas (borde, relleno…) sale una vez
        return out.distinct()
    }

    /** Las etiquetas {\…} fuera, salvo cursiva, negrita y subrayado; \N es salto de línea */
    private fun assText(raw: String): String {
        val sb = StringBuilder()
        val open = linkedSetOf<String>()
        var i = 0
        while (i < raw.length) {
            val c = raw[i]
            if (c == '{') {
                val close = raw.indexOf('}', i)
                if (close < 0) break
                for (m in Regex("""\\([ibu])(\d*)""").findAll(raw.substring(i + 1, close))) {
                    val tag = m.groupValues[1]
                    val on = m.groupValues[2].let { it.isNotEmpty() && it != "0" }
                    if (on && tag !in open) { sb.append("<$tag>"); open += tag }
                    else if (!on && tag in open) { sb.append("</$tag>"); open -= tag }
                }
                i = close + 1
                continue
            }
            if (c == '\\' && i + 1 < raw.length) {
                when (raw[i + 1]) {
                    'N', 'n' -> { sb.append('\n'); i += 2; continue }
                    'h' -> { sb.append(' '); i += 2; continue }
                }
            }
            sb.append(c)
            i++
        }
        for (tag in open.toList().asReversed()) sb.append("</$tag>")
        return sb.toString().lines().joinToString("\n") { it.trim() }.trim()
    }

    private fun fromSrt(text: String): List<Cue> {
        val out = mutableListOf<Cue>()
        val time = Regex("""(\d+):(\d\d):(\d\d)[,.](\d{1,3})\s*-->\s*(\d+):(\d\d):(\d\d)[,.](\d{1,3})""")
        for (block in text.split(Regex("""\n\s*\n"""))) {
            val lines = block.trim().lines()
            val ti = lines.indexOfFirst { time.containsMatchIn(it) }
            if (ti < 0) continue
            val m = time.find(lines[ti])!!.groupValues
            val ms = { h: String, mi: String, s: String, f: String -> ((h.toLong() * 60 + mi.toLong()) * 60 + s.toLong()) * 1000 + f.padEnd(3, '0').toLong() }
            val body = lines.drop(ti + 1).joinToString("\n")
                .replace(Regex("""\{\\[^}]*\}"""), "")                              // {\an8} y compañía
                .replace(Regex("""<(?!/?[ibu]>)[^>]*>""", RegexOption.IGNORE_CASE), "")   // <font color=…> fuera
                .lines().joinToString("\n") { it.trim() }.trim()
            if (body.isNotEmpty()) out += Cue(ms(m[1], m[2], m[3], m[4]), ms(m[5], m[6], m[7], m[8]), body)
        }
        return out
    }

    private fun assTime(s: String): Long? {
        val m = Regex("""(\d+):(\d\d):(\d\d)[.,](\d{1,3})""").find(s)?.groupValues ?: return null
        val frac = m[4].padEnd(3, '0').toLong()
        return ((m[1].toLong() * 60 + m[2].toLong()) * 60 + m[3].toLong()) * 1000 + frac
    }

    private fun ts(ms: Long) = "%02d:%02d:%02d,%03d".format(ms / 3600000, ms / 60000 % 60, ms / 1000 % 60, ms % 1000)
}
