package com.ridialartvision.kemanailocal

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.documentfile.provider.DocumentFile
import com.ridialartvision.kemanailocal.llm.MediaPipeLlmEngine
import com.ridialartvision.kemanailocal.rag.*
import com.ridialartvision.kemanailocal.ui.*
import com.ridialartvision.kemanailocal.voice.KemanTtsService
import com.ridialartvision.kemanailocal.voice.VoxArtAndExportBridge
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.util.UUID

private enum class ActiveScreen { CHAT, RAG, MODELS }

class MainActivity : ComponentActivity() {

    private lateinit var llmEngine: MediaPipeLlmEngine
    private lateinit var ttsService: KemanTtsService

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        llmEngine = MediaPipeLlmEngine(applicationContext)
        ttsService = KemanTtsService(applicationContext)
        val db = (application as KemanApplication).database

        setContent {
            KemanAiLocalTheme {
                KemanMainApp(
                    database = db,
                    llmEngine = llmEngine,
                    ttsService = ttsService
                )
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        ttsService.shutdown()
        llmEngine.close()
    }
}

@Composable
private fun KemanMainApp(
    database: KemanDatabase,
    llmEngine: MediaPipeLlmEngine,
    ttsService: KemanTtsService
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val ragDao = database.ragDao()
    val chatDao = database.chatDao()

    val documents by ragDao.observeDocuments().collectAsState(initial = emptyList())
    val totalChunks by ragDao.observeChunkCount().collectAsState(initial = 0)
    val conversations by chatDao.observeConversations().collectAsState(initial = emptyList())
    val ttsState by ttsService.state.collectAsState()

    var activeScreen by remember { mutableStateOf(ActiveScreen.CHAT) }
    var activeConversationId by remember { mutableStateOf<String?>(null) }
    val messages by remember(activeConversationId) {
        activeConversationId?.let { chatDao.observeMessages(it) } ?: flowOf(emptyList<MessageEntity>())
    }.collectAsState(initial = emptyList())

    var inputText by remember { mutableStateOf("") }
    var composerMode by remember { mutableStateOf("Chat") }
    var isGenerating by remember { mutableStateOf(false) }
    var streamingPreview by remember { mutableStateOf("") }
    var statusNotice by remember { mutableStateOf<String?>(null) }
    var modelStatusMsg by remember { mutableStateOf<String?>(null) }

    val drawerState = rememberDrawerState(DrawerValue.Closed)
    var showModelDropdown by remember { mutableStateOf(false) }
    var showAppearanceDialog by remember { mutableStateOf(false) }
    var showTtsDialog by remember { mutableStateOf(false) }
    var showImportOptionsDialog by remember { mutableStateOf(false) }
    var appearance by remember { mutableStateOf(GlassAppearanceState()) }

    var wallpaperBitmap by remember { mutableStateOf<ImageBitmap?>(null) }
    LaunchedEffect(appearance.wallpaperUri) {
        val uri = appearance.wallpaperUri
        wallpaperBitmap = if (uri == null) null else withContext(Dispatchers.IO) {
            context.contentResolver.openInputStream(uri)?.use { stream ->
                BitmapFactory.decodeStream(stream)?.asImageBitmap()
            }
        }
    }

    val galleryPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        if (uri != null) {
            appearance = appearance.copy(wallpaperUri = uri)
        }
    }

    val documentPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenMultipleDocuments()
    ) { uris ->
        if (uris.isEmpty()) return@rememberLauncherForActivityResult
        scope.launch(Dispatchers.IO) {
            var count = 0
            for (uri in uris) {
                val fileName = queryFileName(context, uri) ?: "document_${System.currentTimeMillis()}.txt"
                runCatching {
                    val extracted = DocumentExtractors.extractText(context, uri, fileName)
                    if (extracted.isNotBlank()) {
                        val folderPath = "Stockage/Documents"
                        val existing = ragDao.findDocumentByNameAndFolder(fileName, folderPath)
                        val docId = existing?.id ?: UUID.randomUUID().toString()
                        if (existing != null) {
                            ragDao.deleteChunksForDocument(docId)
                        }
                        val doc = DocumentEntity(
                            id = docId,
                            name = fileName,
                            folderPath = folderPath,
                            extension = fileName.substringAfterLast('.', "txt"),
                            sizeBytes = extracted.toByteArray().size.toLong(),
                            fullText = extracted,
                            chunkCount = 0,
                            indexedAt = System.currentTimeMillis()
                        )
                        val chunks = BilingualRagEngine.chunkDocument(doc)
                        ragDao.upsertDocument(doc.copy(chunkCount = chunks.size))
                        ragDao.insertChunks(chunks)
                        count++
                    }
                }
            }
            withContext(Dispatchers.Main) {
                statusNotice = "$count document(s) indexé(s) hors-ligne (sans redondance)."
            }
        }
    }

    val folderPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocumentTree()
    ) { treeUri ->
        if (treeUri == null) return@rememberLauncherForActivityResult
        scope.launch(Dispatchers.IO) {
            val rootDir = DocumentFile.fromTreeUri(context, treeUri)
            var count = 0
            rootDir?.listFiles()?.forEach { child ->
                val name = child.name ?: return@forEach
                val ext = name.substringAfterLast('.', "").lowercase()
                if (child.isFile && ext in DocumentExtractors.SUPPORTED_EXTENSIONS) {
                    runCatching {
                        val extracted = DocumentExtractors.extractText(context, child.uri, name)
                        if (extracted.isNotBlank()) {
                            val folder = rootDir.name ?: "Dossier"
                            val existing = ragDao.findDocumentByNameAndFolder(name, folder)
                            val docId = existing?.id ?: UUID.randomUUID().toString()
                            if (existing != null) {
                                ragDao.deleteChunksForDocument(docId)
                            }
                            val doc = DocumentEntity(
                                id = docId,
                                name = name,
                                folderPath = folder,
                                extension = ext,
                                sizeBytes = extracted.toByteArray().size.toLong(),
                                fullText = extracted,
                                chunkCount = 0,
                                indexedAt = System.currentTimeMillis()
                            )
                            val chunks = BilingualRagEngine.chunkDocument(doc)
                            ragDao.upsertDocument(doc.copy(chunkCount = chunks.size))
                            ragDao.insertChunks(chunks)
                            count++
                        }
                    }
                }
            }
            withContext(Dispatchers.Main) {
                statusNotice = "$count fichier(s) du dossier indexé(s)."
            }
        }
    }

    val modelPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        scope.launch(Dispatchers.IO) {
            val fileName = queryFileName(context, uri) ?: "gemma_local.task"
            val totalBytes = queryFileSize(context, uri)
            val destFile = File(context.filesDir, fileName)

            withContext(Dispatchers.Main) {
                modelStatusMsg = "Préparation de la copie du modèle (${String.format("%.1f Go", totalBytes / (1024.0*1024.0*1024.0))})…"
            }

            val copySuccess = runCatching {
                context.contentResolver.openInputStream(uri)?.use { input ->
                    destFile.outputStream().use { output ->
                        val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
                        var bytesCopied = 0L
                        var bytes: Int
                        var lastPercent = -1
                        while (input.read(buffer).also { bytes = it } >= 0) {
                            output.write(buffer, 0, bytes)
                            bytesCopied += bytes
                            if (totalBytes > 0) {
                                val percent = ((bytesCopied * 100) / totalBytes).toInt()
                                if (percent / 5 > lastPercent / 5) {
                                    lastPercent = percent
                                    val copiedGb = bytesCopied.toDouble() / (1024.0 * 1024.0 * 1024.0)
                                    val totalGb = totalBytes.toDouble() / (1024.0 * 1024.0 * 1024.0)
                                    withContext(Dispatchers.Main) {
                                        modelStatusMsg = "Copie en cours : $percent% (${String.format("%.2f", copiedGb)} / ${String.format("%.2f", totalGb)} Go)"
                                    }
                                }
                            }
                        }
                    }
                }
            }.isSuccess

            if (!copySuccess || destFile.length() == 0L) {
                withContext(Dispatchers.Main) {
                    modelStatusMsg = "Erreur : Échec de la copie du fichier modèle depuis le stockage."
                }
                return@launch
            }

            withContext(Dispatchers.Main) {
                modelStatusMsg = "Modèle copié ! Initialisation du moteur MediaPipe en RAM…"
            }

            val result = llmEngine.loadModel(destFile)
            withContext(Dispatchers.Main) {
                modelStatusMsg = result.fold(
                    onSuccess = { "Modèle activé avec succès : $fileName" },
                    onFailure = { "Erreur chargement MediaPipe : ${it.localizedMessage ?: it.message}" }
                )
            }
        }
    }

    fun sendUserMessage(rawPrompt: String) {
        val prompt = rawPrompt.trim()
        if (prompt.isEmpty() || isGenerating) return
        inputText = ""
        isGenerating = true
        streamingPreview = ""

        scope.launch(Dispatchers.IO) {
            val now = System.currentTimeMillis()
            val convId = activeConversationId ?: UUID.randomUUID().toString().also { newId ->
                activeConversationId = newId
                chatDao.upsertConversation(
                    ConversationEntity(
                        id = newId,
                        title = prompt.take(44),
                        updatedAt = now
                    )
                )
            }

            chatDao.insertMessage(
                MessageEntity(
                    id = UUID.randomUUID().toString(),
                    conversationId = convId,
                    role = "user",
                    content = prompt,
                    sourcesSummary = "",
                    timestamp = now
                )
            )

            val allDocs = ragDao.getAllDocuments()
            val allChunks = ragDao.getAllChunks()
            val citations = BilingualRagEngine.search(prompt, allChunks, topK = 4)
            val matchedDoc = BilingualRagEngine.findMatchingDocument(prompt, allDocs)

            val answerBuilder = StringBuilder()
            var sourcesText = ""

            if (llmEngine.isModelLoaded()) {
                val contextSnippet = citations.joinToString("\n\n") {
                    "[Source: ${it.folderPath}/${it.documentName}]\n${it.excerpt}"
                }
                val fullPrompt = if (contextSnippet.isNotBlank()) {
                    "Contexte local:\n$contextSnippet\n\nDemande: $prompt"
                } else {
                    prompt
                }
                llmEngine.generateStreaming(fullPrompt).collect { token ->
                    answerBuilder.append(token)
                    streamingPreview = answerBuilder.toString()
                }
                sourcesText = citations.distinctBy { "${it.folderPath}/${it.documentName}" }
                    .joinToString(" · ") { "${it.folderPath}/${it.documentName}" }
            } else {
                val generated = buildOfflineRagFallback(
                    context = context,
                    prompt = prompt,
                    mode = composerMode,
                    matchedDoc = matchedDoc,
                    citations = citations,
                    lastAssistantText = messages.lastOrNull { it.role == "assistant" }?.content
                )
                answerBuilder.append(generated.first)
                sourcesText = generated.second
            }

            chatDao.insertMessage(
                MessageEntity(
                    id = UUID.randomUUID().toString(),
                    conversationId = convId,
                    role = "assistant",
                    content = answerBuilder.toString(),
                    sourcesSummary = sourcesText,
                    timestamp = System.currentTimeMillis()
                )
            )
            streamingPreview = ""
            isGenerating = false
        }
    }

    ModalNavigationDrawer(
        drawerState = drawerState,
        drawerContent = {
            ModalDrawerSheet(
                drawerContainerColor = Color(0xFF141422).copy(alpha = appearance.glassOpacity.coerceAtLeast(0.82f))
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        KemanBrandLogo(size = 34.dp)
                        Text("Keman AI Local", color = Color(0xFFCDD6F4), fontWeight = FontWeight.SemiBold)
                    }
                    HorizontalDivider(color = Color.White.copy(alpha = 0.1f))
                    Button(
                        onClick = {
                            activeConversationId = null
                            activeScreen = ActiveScreen.CHAT
                            scope.launch { drawerState.close() }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFF59E0B), contentColor = Color(0xFF11111B)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text("Nouvelle discussion")
                    }
                    NavigationDrawerItem(
                        label = { Text("Fond d'écran & Effet verre") },
                        selected = false,
                        onClick = {
                            scope.launch { drawerState.close() }
                            showAppearanceDialog = true
                        },
                        icon = { Icon(Icons.Default.AutoAwesome, null, tint = Color(0xFFF59E0B)) }
                    )
                    NavigationDrawerItem(
                        label = { Text("Tableau de bord RAG (${documents.size})") },
                        selected = activeScreen == ActiveScreen.RAG,
                        onClick = {
                            activeScreen = ActiveScreen.RAG
                            scope.launch { drawerState.close() }
                        },
                        icon = { Icon(Icons.Default.Storage, null, tint = Color(0xFF89B4FA)) }
                    )
                    NavigationDrawerItem(
                        label = { Text("Modèles MediaPipe (.task / .bin)") },
                        selected = activeScreen == ActiveScreen.MODELS,
                        onClick = {
                            activeScreen = ActiveScreen.MODELS
                            scope.launch { drawerState.close() }
                        },
                        icon = { Icon(Icons.Default.Memory, null, tint = Color(0xFF89B4FA)) }
                    )
                    HorizontalDivider(color = Color.White.copy(alpha = 0.1f))
                    Text("Discussions récentes", color = Color(0xFFA6ADC8), style = MaterialTheme.typography.labelSmall)
                    conversations.take(8).forEach { conv ->
                        NavigationDrawerItem(
                            label = { Text(conv.title, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                            selected = conv.id == activeConversationId && activeScreen == ActiveScreen.CHAT,
                            onClick = {
                                activeConversationId = conv.id
                                activeScreen = ActiveScreen.CHAT
                                scope.launch { drawerState.close() }
                            }
                        )
                    }
                }
            }
        }
    ) {
        Box(modifier = Modifier.fillMaxSize().background(Color(0xFF08080F))) {
            // Arrière-plan personnalisé ou dégradé nocturne Gemini
            if (wallpaperBitmap != null) {
                Image(
                    bitmap = wallpaperBitmap!!,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .fillMaxSize()
                        .then(if (appearance.bgBlurDp > 0f) Modifier.blur(appearance.bgBlurDp.dp) else Modifier)
                )
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(Color(0xFF080810).copy(alpha = appearance.backdropScrim))
                )
            } else {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(
                            Brush.verticalGradient(
                                colors = listOf(Color(0xFF08080F), Color(0xFF0D142E))
                            )
                        )
                )
            }

            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .windowInsetsPadding(WindowInsets.safeDrawing)
            ) {
                // Barre supérieure épurée style Gemini
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 8.dp, vertical = 6.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    if (activeScreen != ActiveScreen.CHAT) {
                        TextButton(onClick = { activeScreen = ActiveScreen.CHAT }) {
                            Icon(Icons.AutoMirrored.Filled.ArrowBack, null, tint = Color(0xFFCDD6F4))
                            Spacer(Modifier.width(6.dp))
                            Text("Retour au chat", color = Color(0xFFCDD6F4))
                        }
                    } else {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            IconButton(onClick = { scope.launch { drawerState.open() } }) {
                                Icon(Icons.Default.Menu, contentDescription = "Menu", tint = Color(0xFFCDD6F4))
                            }
                            Box {
                                TextButton(onClick = { showModelDropdown = true }) {
                                    Text("Keman AI", color = Color(0xFFCDD6F4))
                                    Icon(Icons.Default.KeyboardArrowDown, contentDescription = "Options", tint = Color(0xFFA6ADC8))
                                }
                                DropdownMenu(
                                    expanded = showModelDropdown,
                                    onDismissRequest = { showModelDropdown = false }
                                ) {
                                    DropdownMenuItem(
                                        text = {
                                            Text(
                                                if (llmEngine.isModelLoaded())
                                                    "Modèle actif : ${llmEngine.loadedModelName ?: "Gemma"}"
                                                else
                                                    "Aucun modèle chargé (Importer .task / .bin)"
                                            )
                                        },
                                        onClick = {
                                            showModelDropdown = false
                                            activeScreen = ActiveScreen.MODELS
                                        }
                                    )
                                    DropdownMenuItem(
                                        text = { Text("Réglages Voix TTS (FR-Wolof)") },
                                        onClick = {
                                            showModelDropdown = false
                                            showTtsDialog = true
                                        }
                                    )
                                }
                            }
                        }
                    }

                    Row(verticalAlignment = Alignment.CenterVertically) {
                        if (activeScreen == ActiveScreen.CHAT) {
                            IconButton(onClick = { activeConversationId = null }) {
                                Icon(Icons.Default.Edit, contentDescription = "Nouveau chat", tint = Color(0xFFCDD6F4))
                            }
                        }
                        IconButton(onClick = { showAppearanceDialog = true }) {
                            KemanBrandLogo(size = 34.dp)
                        }
                    }
                }

                // Contenu principal
                when (activeScreen) {
                    ActiveScreen.RAG -> {
                        RagDashboardScreen(
                            documents = documents,
                            totalChunks = totalChunks,
                            roomDbSizeBytes = KemanDatabase.getDatabaseSizeBytes(context),
                            onPickFiles = {
                                documentPicker.launch(arrayOf("*/*"))
                            },
                            onReindexAll = {
                                scope.launch(Dispatchers.IO) {
                                    ragDao.getAllDocuments().forEach { doc ->
                                        ragDao.deleteChunksForDocument(doc.id)
                                        val newChunks = BilingualRagEngine.chunkDocument(doc)
                                        ragDao.upsertDocument(doc.copy(chunkCount = newChunks.size))
                                        ragDao.insertChunks(newChunks)
                                    }
                                    withContext(Dispatchers.Main) {
                                        statusNotice = "Index local mis à jour."
                                    }
                                }
                            },
                            onClearIndex = {
                                scope.launch(Dispatchers.IO) {
                                    ragDao.clearAllDocuments()
                                    withContext(Dispatchers.Main) {
                                        statusNotice = "Index local effacé."
                                    }
                                }
                            },
                            onDeleteDocument = { docId ->
                                scope.launch(Dispatchers.IO) { ragDao.deleteDocument(docId) }
                            }
                        )
                    }

                    ActiveScreen.MODELS -> {
                        ModelManagerScreen(
                            loadedModelName = llmEngine.loadedModelName,
                            isModelLoaded = llmEngine.isModelLoaded(),
                            deviceStatus = llmEngine.checkDeviceResources(),
                            statusMessage = modelStatusMsg,
                            onSelectLocalModelFile = {
                                modelPicker.launch(arrayOf("*/*"))
                            }
                        )
                    }

                    ActiveScreen.CHAT -> {
                        if (statusNotice != null) {
                            Surface(
                                modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
                                color = Color(0xFF161624).copy(alpha = appearance.glassOpacity),
                                shape = CircleShape,
                                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.14f))
                            ) {
                                Text(
                                    text = statusNotice!!,
                                    color = Color(0xFF89B4FA),
                                    style = MaterialTheme.typography.bodySmall,
                                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp)
                                )
                            }
                        }

                        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                            if (messages.isEmpty() && streamingPreview.isEmpty()) {
                                Column(
                                    modifier = Modifier
                                        .fillMaxSize()
                                        .padding(horizontal = 24.dp, vertical = 20.dp),
                                    verticalArrangement = Arrangement.SpaceBetween,
                                    horizontalAlignment = Alignment.CenterHorizontally
                                ) {
                                    Spacer(Modifier.height(12.dp))
                                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                        KemanBrandLogo(size = 58.dp)
                                        Spacer(Modifier.height(16.dp))
                                        Text(
                                            text = "Jàmm rekk. C'est à vous !",
                                            color = Color(0xFFEEF2FF),
                                            fontSize = 24.sp,
                                            fontWeight = FontWeight.Medium
                                        )
                                    }
                                    Column(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        listOf(
                                            "Cherche mon document et fais-moi un rapport complet",
                                            "Écris un poème bilingue français-wolof sur la Teranga pour VoxArt",
                                            "Sauvegarde ce texte dans Documents/MesEcrits sous le nom note.md"
                                        ).forEach { suggestion ->
                                            Row(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .clickable { sendUserMessage(suggestion) }
                                                    .padding(vertical = 10.dp, horizontal = 8.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(12.dp)
                                            ) {
                                                Icon(Icons.Default.AutoAwesome, null, tint = Color(0xFFA6ADC8), modifier = Modifier.size(18.dp))
                                                Text(suggestion, color = Color(0xFFDCE2F5), style = MaterialTheme.typography.bodyMedium)
                                            }
                                        }
                                    }
                                }
                            } else {
                                val listState = rememberLazyListState()
                                LaunchedEffect(messages.size, streamingPreview.length) {
                                    if (messages.isNotEmpty()) {
                                        listState.animateScrollToItem(messages.size - 1)
                                    }
                                }
                                LazyColumn(
                                    state = listState,
                                    modifier = Modifier
                                        .fillMaxSize()
                                        .imeNestedScroll()
                                        .padding(horizontal = 14.dp),
                                    verticalArrangement = Arrangement.spacedBy(12.dp),
                                    contentPadding = PaddingValues(vertical = 12.dp)
                                ) {
                                    items(messages, key = { it.id }) { msg ->
                                        val isUser = msg.role == "user"
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = if (isUser) Arrangement.End else Arrangement.Start
                                        ) {
                                            Surface(
                                                color = Color(0xFF161624).copy(alpha = appearance.glassOpacity),
                                                shape = RoundedCornerShape(22.dp),
                                                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.12f)),
                                                modifier = Modifier.widthIn(max = 340.dp)
                                            ) {
                                                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                                    if (!isUser) {
                                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                                            KemanBrandLogo(size = 22.dp)
                                                            Text("Keman AI", color = Color(0xFFCDD6F4), style = MaterialTheme.typography.labelMedium)
                                                        }
                                                    }
                                                    Text(msg.content, color = Color(0xFFF8FAFC), style = MaterialTheme.typography.bodyMedium)
                                                    if (msg.sourcesSummary.isNotBlank()) {
                                                        Text(
                                                            text = "Sources : ${msg.sourcesSummary}",
                                                            color = Color(0xFF89B4FA),
                                                            style = MaterialTheme.typography.labelSmall
                                                        )
                                                    }
                                                    if (!isUser) {
                                                        Row(
                                                            modifier = Modifier.horizontalScroll(rememberScrollState()),
                                                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                                                        ) {
                                                            AssistChip(
                                                                onClick = { VoxArtAndExportBridge.shareToVoxArtStudio(context, msg.content) },
                                                                label = { Text("VoxArt", fontSize = 11.sp) }
                                                            )
                                                            AssistChip(
                                                                onClick = { ttsService.speak(msg.id, msg.content) },
                                                                label = {
                                                                    Text(
                                                                        if (ttsState.activeMessageId == msg.id && ttsState.isSpeaking) "Stop" else "Écouter",
                                                                        fontSize = 11.sp
                                                                    )
                                                                }
                                                            )
                                                            AssistChip(
                                                                onClick = {
                                                                    val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                                                    cm.setPrimaryClip(ClipData.newPlainText("Keman AI", msg.content))
                                                                    statusNotice = "Copié."
                                                                },
                                                                label = { Text("Copier", fontSize = 11.sp) }
                                                            )
                                                            AssistChip(
                                                                onClick = {
                                                                    val pdfFile = VoxArtAndExportBridge.exportStructuredPdf(
                                                                        context,
                                                                        "Synthèse Keman AI Local",
                                                                        msg.content,
                                                                        "keman_${System.currentTimeMillis()}"
                                                                    )
                                                                    statusNotice = "PDF enregistré : ${pdfFile.name}"
                                                                },
                                                                label = { Text("PDF", fontSize = 11.sp) }
                                                            )
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }

                                    if (streamingPreview.isNotEmpty()) {
                                        item {
                                            Surface(
                                                color = Color(0xFF161624).copy(alpha = appearance.glassOpacity),
                                                shape = RoundedCornerShape(22.dp),
                                                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.12f))
                                            ) {
                                                Text(
                                                    text = streamingPreview,
                                                    color = Color(0xFFF8FAFC),
                                                    modifier = Modifier.padding(14.dp)
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        // Sélecteur Chat / Tâche + Barre pilule verre en bas
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 14.dp, vertical = 10.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Surface(
                                color = Color(0xFF161624).copy(alpha = appearance.glassOpacity),
                                shape = CircleShape,
                                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.12f))
                            ) {
                                Row(modifier = Modifier.padding(4.dp)) {
                                    listOf("Chat", "Tâche").forEach { mode ->
                                        val selected = composerMode == mode
                                        Surface(
                                            onClick = { composerMode = mode },
                                            color = if (selected) Color.White.copy(alpha = 0.16f) else Color.Transparent,
                                            shape = CircleShape
                                        ) {
                                            Text(
                                                text = mode,
                                                color = if (selected) Color.White else Color(0xFFA6ADC8),
                                                style = MaterialTheme.typography.labelMedium,
                                                modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp)
                                            )
                                        }
                                    }
                                }
                            }

                            Surface(
                                color = Color(0xFF161624).copy(alpha = appearance.glassOpacity),
                                shape = RoundedCornerShape(28.dp),
                                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.15f)),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 6.dp, vertical = 4.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    IconButton(onClick = { showImportOptionsDialog = true }) {
                                        Icon(Icons.Default.Add, contentDescription = "Options d'importation", tint = Color(0xFFCDD6F4))
                                    }
                                    TextField(
                                        value = inputText,
                                        onValueChange = { inputText = it },
                                        placeholder = { Text("Écrivez à Keman AI…", color = Color(0xFFA6ADC8)) },
                                        colors = TextFieldDefaults.colors(
                                            focusedContainerColor = Color.Transparent,
                                            unfocusedContainerColor = Color.Transparent,
                                            focusedIndicatorColor = Color.Transparent,
                                            unfocusedIndicatorColor = Color.Transparent,
                                            focusedTextColor = Color.White,
                                            unfocusedTextColor = Color.White
                                        ),
                                        maxLines = 4,
                                        modifier = Modifier.weight(1f)
                                    )
                                    IconButton(onClick = { showTtsDialog = true }) {
                                        Icon(Icons.Default.Tune, contentDescription = "Voix TTS", tint = Color(0xFFA6ADC8))
                                    }
                                    IconButton(
                                        onClick = { sendUserMessage(inputText) },
                                        modifier = Modifier
                                            .size(42.dp)
                                            .background(Color(0xFF89B4FA), CircleShape)
                                    ) {
                                        Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Envoyer", tint = Color(0xFF11111B))
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showAppearanceDialog) {
        AppearanceCustomizerDialog(
            state = appearance,
            onUpdate = { appearance = it },
            onPickGalleryImage = {
                galleryPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
            },
            onDismiss = { showAppearanceDialog = false }
        )
    }

    if (showTtsDialog) {
        AlertDialog(
            onDismissRequest = { showTtsDialog = false },
            containerColor = Color(0xFF161624),
            title = { Text("Voix TTS Hors-Ligne (FR / Wolof)", color = Color(0xFFCDD6F4)) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Vitesse : ${String.format("%.2f", ttsState.speechRate)}x", color = Color(0xFFA6ADC8))
                    Slider(
                        value = ttsState.speechRate,
                        onValueChange = { ttsService.updateParameters(it, ttsState.pitch, ttsState.wolofAdaptationEnabled) },
                        valueRange = 0.6f..1.6f
                    )
                    Text("Ton : ${String.format("%.2f", ttsState.pitch)}", color = Color(0xFFA6ADC8))
                    Slider(
                        value = ttsState.pitch,
                        onValueChange = { ttsService.updateParameters(ttsState.speechRate, it, ttsState.wolofAdaptationEnabled) },
                        valueRange = 0.7f..1.4f
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("Phonétique FR-Wolof", color = Color(0xFFCDD6F4))
                        Switch(
                            checked = ttsState.wolofAdaptationEnabled,
                            onCheckedChange = { ttsService.updateParameters(ttsState.speechRate, ttsState.pitch, it) }
                        )
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showTtsDialog = false }) {
                    Text("Fermer", color = Color(0xFFF59E0B))
                }
            }
        )
    }

    if (showImportOptionsDialog) {
        AlertDialog(
            onDismissRequest = { showImportOptionsDialog = false },
            containerColor = Color(0xFF161624),
            title = { Text("Importer dans le RAG local", color = Color(0xFFCDD6F4)) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(
                        "Documents (.pdf, .docx)" to arrayOf("*/*"),
                        "Textes & Notes (.txt, .md)" to arrayOf("*/*"),
                        "Sous-titres & Paroles (.srt, .vtt, .lrc)" to arrayOf("*/*"),
                        "Données structurées (.json, .csv)" to arrayOf("*/*"),
                        "Tous formats compatibles (.pdf,.docx,.txt,.md,.srt,.json,.csv)" to arrayOf("*/*")
                    ).forEach { (label, mimes) ->
                        OutlinedButton(
                            onClick = {
                                showImportOptionsDialog = false
                                documentPicker.launch(mimes)
                            },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(label, color = Color(0xFFCDD6F4))
                        }
                    }
                    Button(
                        onClick = {
                            showImportOptionsDialog = false
                            folderPicker.launch(null)
                        },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color(0xFFF59E0B),
                            contentColor = Color(0xFF11111B)
                        ),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text("Explorer un dossier complet")
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showImportOptionsDialog = false }) {
                    Text("Annuler", color = Color(0xFFA6ADC8))
                }
            }
        )
    }
}

private fun queryFileName(context: Context, uri: Uri): String? {
    context.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
        val nameIndex = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
        if (cursor.moveToFirst() && nameIndex >= 0) {
            return cursor.getString(nameIndex)
        }
    }
    return uri.lastPathSegment
}

private fun queryFileSize(context: Context, uri: Uri): Long {
    context.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
        val sizeIndex = cursor.getColumnIndex(OpenableColumns.SIZE)
        if (cursor.moveToFirst() && sizeIndex >= 0) {
            return cursor.getLong(sizeIndex)
        }
    }
    return -1L
}

private fun buildOfflineRagFallback(
    context: Context,
    prompt: String,
    mode: String,
    matchedDoc: DocumentEntity?,
    citations: List<RagCitation>,
    lastAssistantText: String?
): Pair<String, String> {
    val saveMatch = Regex(
        "(?:sauvegarde|enregistre|ecris|écris)\\s+(?:ce texte|cette reponse|le texte)?\\s*(?:dans|vers)?\\s*([^\\s]+)\\s+(?:sous le nom|nomme)\\s+([^\\s.,;!?]+)",
        RegexOption.IGNORE_CASE
    ).find(prompt)

    if (saveMatch != null) {
        val folder = saveMatch.groupValues[1]
        val name = saveMatch.groupValues[2]
        val content = lastAssistantText ?: prompt
        val saved = VoxArtAndExportBridge.saveDirectTextFile(context, folder, name, content)
        return "Jàmm rekk. Texte sauvegardé dans : ${saved.absolutePath}" to ""
    }

    if (matchedDoc != null) {
        val report = buildString {
            appendLine("Rapport structuré — ${matchedDoc.name}")
            appendLine()
            appendLine("Source : ${matchedDoc.folderPath}/${matchedDoc.name}")
            appendLine()
            appendLine(matchedDoc.fullText.take(1200))
        }
        return report to "${matchedDoc.folderPath}/${matchedDoc.name}"
    }

    if (citations.isNotEmpty()) {
        val body = citations.joinToString("\n\n") {
            "• D'après ${it.folderPath}/${it.documentName} :\n${it.excerpt}"
        }
        val srcs = citations.distinctBy { "${it.folderPath}/${it.documentName}" }
            .joinToString(" · ") { "${it.folderPath}/${it.documentName}" }
        return "Nanga def. Résultats locaux ($mode) :\n\n$body" to srcs
    }

    return "Jàmm rekk ! Keman AI Local est prêt ($mode). Indexez des documents ou chargez un modèle Gemma .task/.bin depuis le menu pour des réponses complètes." to ""
}
