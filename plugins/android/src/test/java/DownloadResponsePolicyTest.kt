package org.spotidrome.nativeplayer

import org.junit.Test

class DownloadResponsePolicyTest {
    @Test fun originalFlacIsAccepted() = DownloadResponsePolicy.validate("audio/flac", false)
    @Test fun mp3WithMimeParametersIsAccepted() = DownloadResponsePolicy.validate("Audio/MPEG; charset=binary", true)
    @Test(expected = IllegalArgumentException::class)
    fun originalFlacCannotMasqueradeAsMp3() = DownloadResponsePolicy.validate("audio/flac", true)
    @Test(expected = IllegalArgumentException::class)
    fun missingFormatFailsClosedForMp3() = DownloadResponsePolicy.validate(null, true)
    @Test(expected = IllegalArgumentException::class)
    fun apiErrorCannotBeSavedAsOriginalAudio() = DownloadResponsePolicy.validate("application/json", false)
    @Test(expected = IllegalArgumentException::class)
    fun loginPageCannotBeSavedAsMp3() = DownloadResponsePolicy.validate("text/html", true)
}
