import { Test, TestingModule } from '@nestjs/testing';
import { UsersService } from './users.service';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Users } from './entities/users.entity';
import { AccessProfileService } from '../access-profile/access-profile.service';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { PasswordHasher } from '../common/security/password-hasher';
import { Not } from 'typeorm';
import { UpdateUserDto } from './dto/update-user.dto';
import { ForbiddenException } from '@nestjs/common';
import {
	Permission,
	PermissionLevel,
	PermissionModule,
	PermissionScope,
} from '../access-profile/entities/access-profile.entity';
import { AuthenticatedUser } from '../auth/types/authenticated-user';

const readPermissions = {
	[PermissionModule.USERS]: {
		permission: PermissionLevel.READ,
		scope: PermissionScope.OWN_CHURCH,
	},
} as unknown as Permission;

const fullPermissions = {
	[PermissionModule.USERS]: {
		permission: PermissionLevel.FULL,
		scope: PermissionScope.OWN_CHURCH,
	},
} as unknown as Permission;

describe('UsersService', () => {
	let service: UsersService;
	let mockUsersRepository: {
		exists: jest.Mock;
		save: jest.Mock;
		find: jest.Mock;
		findOne: jest.Mock;
		merge: jest.Mock;
	};
	let userData: Users;

	let mockAccessProfileService: {
		findOneOrFail: jest.Mock;
		findOne: jest.Mock;
	};
	let mockPasswordHasher: {
		hash: jest.Mock;
	};

	beforeEach(async () => {
		mockUsersRepository = {
			exists: jest.fn(),
			save: jest.fn().mockImplementation((user: Users) => user),
			find: jest.fn(),
			findOne: jest.fn(),
			merge: jest.fn(),
		};

		mockAccessProfileService = {
			findOneOrFail: jest.fn(),
			findOne: jest.fn(),
		};
		mockPasswordHasher = {
			hash: jest.fn().mockResolvedValue('senha_com_hash'),
		};

		userData = {
			id: 'uuid-teste',
			name: 'John Doe',
			email: 'johndoe@email.com',
			password: 'hash_senha',
			access_profile_id: 'uuid-access-profile',
			status: 'ACTIVE',
			createdAt: new Date(),
			updatedAt: new Date(),
		};

		const module: TestingModule = await Test.createTestingModule({
			providers: [
				UsersService,
				{
					provide: getRepositoryToken(Users),
					useValue: mockUsersRepository,
				},
				{
					provide: AccessProfileService,
					useValue: mockAccessProfileService,
				},
				{
					provide: PasswordHasher,
					useValue: mockPasswordHasher,
				},
			],
		}).compile();

		service = module.get<UsersService>(UsersService);
	});

	it('deve filtrar usuários pela igreja do usuário no escopo OWN_CHURCH', async () => {
		const authenticatedUser: AuthenticatedUser = {
			id: 'uuid-authenticated-user',
			email: 'user@email.com',
			accessProfileId: 'uuid-profile',
			churchId: 'uuid-own-church',
			tokenType: 'access',
		};
		mockAccessProfileService.findOne.mockResolvedValue({
			permissions: {
				[PermissionModule.USERS]: {
					permission: PermissionLevel.READ,
					scope: PermissionScope.OWN_CHURCH,
				},
			},
		});
		mockUsersRepository.find.mockResolvedValue([]);

		await service.findAll(authenticatedUser, readPermissions);

		expect(mockUsersRepository.find).toHaveBeenCalledWith(
			expect.objectContaining({
				where: { church_id: authenticatedUser.churchId },
			}),
		);
	});

	it('deve negar atualização quando o perfil possui somente READ', async () => {
		const authenticatedUser: AuthenticatedUser = {
			id: 'uuid-authenticated-user',
			email: 'user@email.com',
			accessProfileId: 'uuid-profile',
			churchId: 'uuid-own-church',
			tokenType: 'access',
		};
		mockUsersRepository.findOne.mockResolvedValue({
			...userData,
			church_id: authenticatedUser.churchId,
		});
		mockAccessProfileService.findOne.mockResolvedValue({
			permissions: {
				[PermissionModule.USERS]: {
					permission: PermissionLevel.READ,
					scope: PermissionScope.OWN_CHURCH,
				},
			},
		});

		await expect(
			service.update(
				'uuid-teste',
				{ name: 'Updated' },
				authenticatedUser,
				readPermissions,
			),
		).rejects.toThrow(ForbiddenException);
	});

	it('deve negar leitura de usuário vinculado a outra igreja', async () => {
		const authenticatedUser: AuthenticatedUser = {
			id: 'uuid-authenticated-user',
			email: 'user@email.com',
			accessProfileId: 'uuid-profile',
			churchId: 'uuid-own-church',
			tokenType: 'access',
		};
		mockUsersRepository.findOne.mockResolvedValue({
			...userData,
			church_id: 'uuid-other-church',
		});
		mockAccessProfileService.findOne.mockResolvedValue({
			permissions: {
				[PermissionModule.USERS]: {
					permission: PermissionLevel.READ,
					scope: PermissionScope.OWN_CHURCH,
				},
			},
		});

		await expect(
			service.findOne('uuid-teste', authenticatedUser, readPermissions),
		).rejects.toThrow(ForbiddenException);
	});
	describe('Criação de usuário', () => {
		it('deve impedir que um usuário OWN_CHURCH crie usuário em outra igreja', async () => {
			const authenticatedUser: AuthenticatedUser = {
				id: 'uuid-authenticated-user',
				email: 'user@email.com',
				accessProfileId: 'uuid-profile',
				churchId: 'uuid-own-church',
				tokenType: 'access',
			};
			mockUsersRepository.findOne.mockResolvedValue({
				...userData,
				id: authenticatedUser.id,
				church_id: authenticatedUser.churchId,
			});
			mockAccessProfileService.findOne.mockResolvedValue({
				permissions: {
					[PermissionModule.USERS]: {
						permission: PermissionLevel.FULL,
						scope: PermissionScope.OWN_CHURCH,
					},
				},
			});

			await expect(
				service.create(
					{
						name: 'New User',
						email: 'new@email.com',
						password: 'password123',
						access_profile_id: 'uuid-target-profile',
						church_id: 'uuid-other-church',
					},
					authenticatedUser,
					fullPermissions,
				),
			).rejects.toThrow(ForbiddenException);
			expect(mockUsersRepository.save).not.toHaveBeenCalled();
		});

		it('deve vincular o novo usuário à igreja do criador OWN_CHURCH', async () => {
			const authenticatedUser: AuthenticatedUser = {
				id: 'uuid-authenticated-user',
				email: 'user@email.com',
				accessProfileId: 'uuid-profile',
				churchId: 'uuid-own-church',
				tokenType: 'access',
			};
			mockUsersRepository.findOne.mockResolvedValue({
				...userData,
				id: authenticatedUser.id,
				church_id: authenticatedUser.churchId,
			});
			mockUsersRepository.exists.mockResolvedValue(false);
			mockAccessProfileService.findOne.mockResolvedValue({
				permissions: {
					[PermissionModule.USERS]: {
						permission: PermissionLevel.FULL,
						scope: PermissionScope.OWN_CHURCH,
					},
				},
			});
			mockAccessProfileService.findOneOrFail.mockResolvedValue({
				id: 'uuid-target-profile',
				name: 'LOCAL',
			});

			await service.create(
				{
					name: 'New User',
					email: 'new@email.com',
					password: 'password123',
					access_profile_id: 'uuid-target-profile',
				},
				authenticatedUser,
				fullPermissions,
			);

			expect(mockUsersRepository.save).toHaveBeenCalledWith(
				expect.objectContaining({ church_id: authenticatedUser.churchId }),
			);
		});

		it('deve ser possível cadastrar um usuário com perfil válido', async () => {
			const userDataCreated = {
				name: 'John Doe',
				email: 'johndoe@email.com',
				password: '12345678',
				access_profile_id: 'uuid-admin',
			};

			mockAccessProfileService.findOneOrFail.mockResolvedValue({
				id: 'uuid-admin',
				name: 'ADMIN',
			});

			mockUsersRepository.exists.mockResolvedValue(false);

			mockUsersRepository.save.mockResolvedValue({
				...userDataCreated,
				id: 'uuid-admin',
				status: 'ACTIVE',
				createdAt: new Date(),
				updatedAt: new Date(),
			});

			const result = await service.create(userDataCreated);
			const saveCalls = mockUsersRepository.save.mock.calls as Array<[Users]>;
			const savedUser = saveCalls[0][0];

			expect(result.status).toBe('ACTIVE');
			expect(result).not.toHaveProperty('password');
			expect(mockUsersRepository.exists).toHaveBeenCalledWith({
				where: { email: 'johndoe@email.com' },
			});
			expect(mockAccessProfileService.findOneOrFail).toHaveBeenCalledWith(
				'uuid-admin',
			);
			expect(savedUser).toEqual(
				expect.objectContaining({
					name: userDataCreated.name,
					email: userDataCreated.email,
					access_profile_id: 'uuid-admin',
					status: 'ACTIVE',
				}),
			);
		});

		it('deve gerar um hash de senha', async () => {
			const createUserData = {
				name: 'John Doe',
				email: 'johndoe@email.com',
				password: '12345678',
				access_profile_id: 'uuid-admin',
			};
			const generatedPasswordHash = '$2b$10$senha-transformada-em-hash';

			mockUsersRepository.exists.mockResolvedValue(false);
			mockAccessProfileService.findOneOrFail.mockResolvedValue({
				id: 'uuid-admin',
				name: 'ADMIN',
			});
			mockPasswordHasher.hash.mockResolvedValue(generatedPasswordHash);

			await service.create(createUserData);

			const saveCalls = mockUsersRepository.save.mock.calls as Array<[Users]>;
			const savedUser = saveCalls[0][0];

			expect(mockPasswordHasher.hash).toHaveBeenCalledWith(
				createUserData.password,
			);
			expect(savedUser.password).toBe(generatedPasswordHash);
			expect(savedUser.password).not.toBe(createUserData.password);
		});

		it('deve impedir o cadastro de um usuário quando o email já estiver cadastrado', async () => {
			const userDataCreated = {
				name: 'John Doe',
				email: 'johndoe@email.com',
				password: '12345678',
				access_profile_id: 'uuid-admin',
			};

			mockUsersRepository.exists.mockResolvedValue(true);

			await expect(service.create(userDataCreated)).rejects.toThrow(
				ConflictException,
			);
		});

		it('deve impedir o cadastro de um usuário quando o perfil não existir', async () => {
			const userDataCreated = {
				name: 'John Doe',
				email: 'johndoe@email.com',
				password: '12345678',
				access_profile_id: 'uuid-admin',
			};

			mockAccessProfileService.findOneOrFail.mockRejectedValue(
				new NotFoundException('O perfil de acesso não existe!'),
			);

			await expect(service.create(userDataCreated)).rejects.toThrow(
				NotFoundException,
			);
		});

		it('não deve permitir criar um segundo usuário com perfil OWNER', async () => {
			const createUserOwner = {
				name: 'John Doe',
				email: 'johndoe@email.com',
				password: 'hash_senha',
				access_profile_id: 'uuid-owner',
			};

			mockUsersRepository.exists
				.mockResolvedValueOnce(false)
				.mockResolvedValueOnce(true);

			mockAccessProfileService.findOneOrFail.mockResolvedValue({
				id: 'uuid-owner',
				name: 'OWNER',
			});

			await expect(service.create(createUserOwner)).rejects.toThrow(
				ConflictException,
			);
			expect(mockUsersRepository.exists).toHaveBeenNthCalledWith(2, {
				where: { access_profile_id: 'uuid-owner' },
			});
			expect(mockUsersRepository.save).not.toHaveBeenCalled();
		});
	});

	it('deve ser possível buscar um usuário pelo seu id', async () => {
		const userWithoutPassword = { ...userData };
		delete userWithoutPassword.password;
		mockUsersRepository.findOne.mockResolvedValue(userData);

		const result = await service.findOneOrFail('uuid-teste');

		expect(result).toEqual(userWithoutPassword);
		expect(result).not.toHaveProperty('password');
		expect(mockUsersRepository.findOne).toHaveBeenCalledWith({
			where: { id: 'uuid-teste' },
		});
	});

	it('deve emitir um erro quando o usuário não existir', async () => {
		mockUsersRepository.findOne.mockResolvedValue(null);

		await expect(service.findOneOrFail('uuid-inexistente')).rejects.toThrow(
			NotFoundException,
		);
	});

	it('deve buscar um usuário pelo email incluindo a senha para autenticação', async () => {
		mockUsersRepository.findOne.mockResolvedValue(userData);

		const result = await service.findByEmail(userData.email);

		expect(result).toEqual(userData);
		expect(mockUsersRepository.findOne).toHaveBeenCalledWith({
			where: { email: userData.email },
			select: {
				id: true,
				name: true,
				email: true,
				password: true,
				status: true,
				access_profile_id: true,
				church_id: true,
				member_id: true,
				last_access_at: true,
				createdAt: true,
				updatedAt: true,
			},
		});
	});

	it('deve listar todos os usuários cadastrados', async () => {
		const userWithoutPassword = { ...userData };
		delete userWithoutPassword.password;
		mockUsersRepository.find.mockResolvedValue([userData]);

		const result = await service.findAll();

		expect(result).toEqual([userWithoutPassword]);
		expect(result[0]).not.toHaveProperty('password');
		expect(mockUsersRepository.find).toHaveBeenCalledWith({
			where: {},
			select: {
				id: true,
				name: true,
				email: true,
				status: true,
				access_profile_id: true,
				church_id: true,
				member_id: true,
				last_access_at: true,
				createdAt: true,
				updatedAt: true,
			},
		});
	});

	describe('Atualização de usuário', () => {
		it('deve ser possível atualizar um usuário', async () => {
			const updatedDataUser = {
				email: 'johndoe2@email.com',
			};

			const mergedDataUser = {
				...userData,
				...updatedDataUser,
			};
			const userWithoutPassword = { ...mergedDataUser };
			delete userWithoutPassword.password;

			mockUsersRepository.findOne.mockResolvedValue(userData);
			mockUsersRepository.exists.mockResolvedValue(false);
			mockUsersRepository.merge.mockImplementation(
				(existing: Users, updated) => {
					Object.assign(existing, updated);

					return existing;
				},
			);

			mockUsersRepository.save.mockResolvedValue(mergedDataUser);

			const result = await service.update('uuid-teste', updatedDataUser);
			const mergeCalls = mockUsersRepository.merge.mock.calls as Array<
				[Users, typeof updatedDataUser]
			>;
			const existingUserSentToMerge = mergeCalls[0][0];

			expect(result).toEqual(userWithoutPassword);
			expect(result).not.toHaveProperty('password');
			expect(mockUsersRepository.merge).toHaveBeenCalledWith(
				existingUserSentToMerge,
				updatedDataUser,
			);
			expect(existingUserSentToMerge).not.toHaveProperty('password');
			expect(mockUsersRepository.save).toHaveBeenCalled();
		});

		it('não deve permitir atualizar last_access_at pelo update público', async () => {
			const lastAccessAt = new Date('2026-09-21T12:00:00.000Z');
			const updateData = {
				last_access_at: lastAccessAt,
			} as unknown as UpdateUserDto;

			mockUsersRepository.findOne.mockResolvedValue(userData);

			await service.update('uuid-teste', updateData);

			expect(mockUsersRepository.merge).toHaveBeenCalledWith(
				expect.anything(),
				{},
			);
		});

		it('não deve permitir a atualização para um email existente', async () => {
			const updatedDataUser = {
				email: 'existing@email.com',
			};

			mockUsersRepository.findOne.mockResolvedValue(userData);
			mockUsersRepository.exists.mockResolvedValue(true);

			await expect(
				service.update('uuid-teste', updatedDataUser),
			).rejects.toThrow(ConflictException);
			expect(mockUsersRepository.exists).toHaveBeenCalledWith({
				where: {
					id: Not('uuid-teste'),
					email: 'existing@email.com',
				},
			});
			expect(mockUsersRepository.save).not.toHaveBeenCalled();
		});

		it('não deve permitir a atualização de um usuário para um perfil OWNER existente', async () => {
			const updatedDataUser = {
				access_profile_id: 'uuid-owner',
			};

			mockUsersRepository.findOne.mockResolvedValue(userData);
			mockAccessProfileService.findOneOrFail.mockResolvedValue({
				id: 'uuid-owner',
				name: 'OWNER',
			});
			mockUsersRepository.exists.mockResolvedValue(true);

			await expect(
				service.update('uuid-teste', updatedDataUser),
			).rejects.toThrow(ConflictException);
			expect(mockAccessProfileService.findOneOrFail).toHaveBeenCalledWith(
				'uuid-owner',
			);
			expect(mockUsersRepository.exists).toHaveBeenCalledWith({
				where: { access_profile_id: 'uuid-owner' },
			});
			expect(mockUsersRepository.save).not.toHaveBeenCalled();
		});
	});

	it('deve atualizar o último acesso por uma operação interna', async () => {
		const lastAccessAt = new Date('2026-09-21T12:00:00.000Z');
		mockUsersRepository.findOne.mockResolvedValue(userData);

		await service.updateLastAccessAt('uuid-teste', lastAccessAt);

		expect(mockUsersRepository.save).toHaveBeenCalledWith(
			expect.objectContaining({
				id: 'uuid-teste',
				last_access_at: lastAccessAt,
			}),
		);
	});

	it('deve ser possível inativar um usuário', async () => {
		mockUsersRepository.findOne.mockResolvedValue(userData);

		await service.inactiveUser('uuid-teste');

		expect(mockUsersRepository.save).toHaveBeenCalledWith(
			expect.objectContaining({
				id: 'uuid-teste',
				status: 'INACTIVE',
			}),
		);
	});

	it('não deve salvar novamente um usuário que já está inativo', async () => {
		userData.status = 'INACTIVE';
		mockUsersRepository.findOne.mockResolvedValue(userData);

		await service.inactiveUser('uuid-teste');

		expect(userData.status).toEqual('INACTIVE');
		expect(mockUsersRepository.save).not.toHaveBeenCalled();
	});
});
