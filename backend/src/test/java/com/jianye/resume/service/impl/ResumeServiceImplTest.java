package com.jianye.resume.service.impl;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import com.jianye.resume.cache.ResumeCache;
import com.jianye.resume.dto.ResumeDocumentDTO;
import com.jianye.resume.exception.BusinessException;
import com.jianye.resume.mapper.ResumeMapper;
import com.jianye.resume.vo.ResumeSnapshotVO;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * 在启用缓存的条件下验证简历归属、读写竞争和缓存故障处理。
 *
 * @author Kevin2Leo
 * @since 2026-12-22
 */
@ExtendWith(MockitoExtension.class)
class ResumeServiceImplTest {

    private static final Duration TTL = Duration.ofMinutes(10);

    @Mock
    private ResumeMapper resumeMapper;

    @Mock
    private StringRedisTemplate redisTemplate;

    @Mock
    private ValueOperations<String, String> valueOperations;

    private final UUID ownerId = UUID.randomUUID();
    private final UUID resumeId = UUID.randomUUID();
    private final String owner = ownerId.toString();
    private final String id = resumeId.toString();
    private final String keyPrefix = "jianye:resume:v2:" + owner + ":" + id + ":";
    private final JsonMapper jsonMapper = JsonMapper.builder().build();
    private final ResumeDocumentDTO document = new ResumeDocumentDTO(
            resumeId, "开发工程师", "",
            Map.of("name", "示例", "phone", "", "email", "", "role", "", "city", "", "experience", "", "photo", ""),
            List.of(), new ResumeDocumentDTO.Style("wave", "#106454", 0, 15, 26, 1.8, 44), 123L, false);

    private ResumeServiceImpl resumeService;

    @BeforeEach
    void setUp() {
        resumeService = new ResumeServiceImpl(resumeMapper, new ResumeCache(redisTemplate, TTL), jsonMapper);
    }

    @Test
    @DisplayName("数据库未确认归属时，不访问任何缓存")
    void invisibleResumeNeverReadsCache() {
        when(resumeMapper.getRevision(owner, id)).thenReturn(Optional.empty());

        BusinessException error = assertThrows(BusinessException.class,
                () -> resumeService.getResume(ownerId, resumeId));

        assertEquals(BusinessException.Reason.RESUME_NOT_FOUND, error.getReason());
        verifyNoInteractions(redisTemplate);
    }

    @Test
    @DisplayName("读正文时发生并发更新，只回填重新获取的新版本")
    void changedRevisionOnlyCachesNewPayload() {
        String payload = jsonMapper.writeValueAsString(document);
        when(redisTemplate.opsForValue()).thenReturn(valueOperations);
        when(resumeMapper.getRevision(owner, id)).thenReturn(Optional.of(1L)).thenReturn(Optional.of(2L));
        when(resumeMapper.getPayload(owner, id, 1L)).thenReturn(Optional.empty());
        when(resumeMapper.getPayload(owner, id, 2L)).thenReturn(Optional.of(payload));

        ResumeSnapshotVO result = resumeService.getResume(ownerId, resumeId);

        assertEquals(new ResumeSnapshotVO(2L, document), result);
        verify(valueOperations, never()).set(keyPrefix + 1, payload, TTL);
        verify(valueOperations).set(keyPrefix + 2, payload, TTL);
    }

    @Test
    @DisplayName("Redis 不可用时，按当前账号和版本从数据库读取正文")
    void redisFailureFallsBackToDatabase() {
        when(resumeMapper.getRevision(owner, id)).thenReturn(Optional.of(1L));
        when(redisTemplate.opsForValue()).thenThrow(new RedisConnectionFailureException("模拟缓存断连"));
        when(resumeMapper.getPayload(owner, id, 1L)).thenReturn(Optional.of(jsonMapper.writeValueAsString(document)));

        assertEquals(new ResumeSnapshotVO(1L, document), resumeService.getResume(ownerId, resumeId));
    }
}
