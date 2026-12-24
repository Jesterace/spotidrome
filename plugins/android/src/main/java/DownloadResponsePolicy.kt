package org.spotidrome.nativeplayer

object DownloadResponsePolicy {
    fun validate(contentType: String?, expectsMp3: Boolean) {
        val mime = contentType?.substringBefore(';')?.trim()?.lowercase().orEmpty()
        require(mime !in setOf("application/json", "application/xml", "text/xml", "text/html", "text/plain")) {
            "Navidrome returned an error instead of audio. Check the server and retry."
        }
        require(!expectsMp3 || mime in setOf("audio/mpeg", "audio/mp3", "audio/x-mp3")) {
            "Navidrome did not return MP3 audio. Enable MP3 transcoding on the server or choose Original download quality."
        }
    }
}
