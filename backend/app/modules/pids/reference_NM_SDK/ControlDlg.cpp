// ControlsDlg.cpp : implementation file
//

#include "stdafx.h"
#include "TestTcpIp.h"
#include "ControlDlg.h"


// CControlsDlg dialog

IMPLEMENT_DYNAMIC(CControlDlg, CDialog)
CControlDlg::CControlDlg(int nDevice, int nControl, CWnd* pParent /*=NULL*/)
	: CDialog(CControlDlg::IDD, pParent)
	, m_nDevice(nDevice>0?nDevice:1)
	, m_nControl(nControl)
{
}

CControlDlg::~CControlDlg()
{
}

void CControlDlg::DoDataExchange(CDataExchange* pDX)
{
	CDialog::DoDataExchange(pDX);
	DDX_Text(pDX, IDC_DEVICE, m_nDevice);
	DDV_MinMaxInt(pDX, m_nDevice, 0, 128);
	DDX_Control(pDX, IDC_DEVICE_SPN, m_spnDevice);
	DDX_Text(pDX, IDC_CONTROL, m_nControl);
	DDV_MinMaxInt(pDX, m_nControl, 1, 256);
	DDX_Control(pDX, IDC_CONTROL_SPN, m_spnControl);
}


BEGIN_MESSAGE_MAP(CControlDlg, CDialog)
	ON_BN_CLICKED(IDC_SET, OnBnClickedSet)
	ON_BN_CLICKED(IDC_CLEAR, OnBnClickedClear)
END_MESSAGE_MAP()


// CControlsDlg message handlers

BOOL CControlDlg::OnInitDialog()
{
	CDialog::OnInitDialog();

	m_spnDevice.SetRange(0, 128 );
	m_spnControl.SetRange(1, 256 );

	return TRUE;  // return TRUE unless you set the focus to a control
	// EXCEPTION: OCX Property Pages should return FALSE
}

void CControlDlg::OnBnClickedSet()
{
	UpdateData( true );
	EndDialog( 1 );
}

void CControlDlg::OnBnClickedClear()
{
	UpdateData( true );
	EndDialog( 0 );
}
