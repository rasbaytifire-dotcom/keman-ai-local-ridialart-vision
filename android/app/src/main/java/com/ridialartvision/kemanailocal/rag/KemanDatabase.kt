package com.ridialartvision.kemanailocal.rag

import android.content.Context
import androidx.room.*
import kotlinx.coroutines.flow.Flow

@Entity(tableName = "indexed_documents")
data class DocumentEntity(
    @PrimaryKey val id: String,
    val name: String,
    val folderPath: String,
    val extension: String,
    val sizeBytes: Long,
    val fullText: String,
    val chunkCount: Int,
    val indexedAt: Long,
    val isCulturalSheet: Boolean = false
)

@Entity(
    tableName = "document_chunks",
    foreignKeys = [
        ForeignKey(
            entity = DocumentEntity::class,
            parentColumns = ["id"],
            childColumns = ["documentId"],
            onDelete = ForeignKey.CASCADE
        )
    ],
    indices = [Index("documentId")]
)
data class ChunkEntity(
    @PrimaryKey val id: String,
    val documentId: String,
    val documentName: String,
    val folderPath: String,
    val chunkIndex: Int,
    val text: String,
    val serializedTermFreq: String,
    val tokenCount: Int
)

@Entity(tableName = "conversations")
data class ConversationEntity(
    @PrimaryKey val id: String,
    val title: String,
    val updatedAt: Long
)

@Entity(
    tableName = "messages",
    foreignKeys = [
        ForeignKey(
            entity = ConversationEntity::class,
            parentColumns = ["id"],
            childColumns = ["conversationId"],
            onDelete = ForeignKey.CASCADE
        )
    ],
    indices = [Index("conversationId")]
)
data class MessageEntity(
    @PrimaryKey val id: String,
    val conversationId: String,
    val role: String,
    val content: String,
    val sourcesSummary: String,
    val timestamp: Long
)

@Dao
interface RagDao {
    @Query("SELECT * FROM indexed_documents ORDER BY indexedAt DESC")
    fun observeDocuments(): Flow<List<DocumentEntity>>

    @Query("SELECT * FROM indexed_documents")
    suspend fun getAllDocuments(): List<DocumentEntity>

    @Query("SELECT * FROM document_chunks")
    suspend fun getAllChunks(): List<ChunkEntity>

    @Query("SELECT COUNT(*) FROM document_chunks")
    fun observeChunkCount(): Flow<Int>

    @Query("SELECT * FROM indexed_documents WHERE name = :name AND folderPath = :folderPath LIMIT 1")
    suspend fun findDocumentByNameAndFolder(name: String, folderPath: String): DocumentEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertDocument(doc: DocumentEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertChunks(chunks: List<ChunkEntity>)

    @Query("DELETE FROM document_chunks WHERE documentId = :docId")
    suspend fun deleteChunksForDocument(docId: String)

    @Query("DELETE FROM indexed_documents WHERE id = :docId")
    suspend fun deleteDocument(docId: String)

    @Query("DELETE FROM indexed_documents")
    suspend fun clearAllDocuments()
}

@Dao
interface ChatDao {
    @Query("SELECT * FROM conversations ORDER BY updatedAt DESC")
    fun observeConversations(): Flow<List<ConversationEntity>>

    @Query("SELECT * FROM messages WHERE conversationId = :convId ORDER BY timestamp ASC")
    fun observeMessages(convId: String): Flow<List<MessageEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertConversation(conv: ConversationEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertMessage(msg: MessageEntity)

    @Query("DELETE FROM conversations WHERE id = :convId")
    suspend fun deleteConversation(convId: String)
}

@Database(
    entities = [
        DocumentEntity::class,
        ChunkEntity::class,
        ConversationEntity::class,
        MessageEntity::class
    ],
    version = 1,
    exportSchema = false
)
abstract class KemanDatabase : RoomDatabase() {
    abstract fun ragDao(): RagDao
    abstract fun chatDao(): ChatDao

    companion object {
        const val DB_NAME = "keman_local_rag.db"

        fun getDatabaseSizeBytes(context: Context): Long {
            val dbFile = context.getDatabasePath(DB_NAME)
            val walFile = context.getDatabasePath("$DB_NAME-wal")
            return (if (dbFile.exists()) dbFile.length() else 0L) +
                (if (walFile.exists()) walFile.length() else 0L)
        }
    }
}
